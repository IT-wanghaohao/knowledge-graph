import 'fake-indexeddb/auto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { GraphDocument } from '../src/graph/document.ts'
import { addNode } from '../src/graph/edit.ts'
import { listVersions, saveVersion } from '../src/graph/history.ts'
import { readBackup, restoreCopies } from '../src/graph/backup.ts'

// Exercise commit acknowledgement and reopening, not just in-memory Yjs edits.
test('saved edits and versions survive closing and reopening a document', async () => {
  const id = crypto.randomUUID()
  const doc = new GraphDocument(id)
  await doc.open()
  const node = doc.edit((graph) => addNode(graph, '持久化测试'))
  saveVersion(doc, '检查点')
  assert.equal(doc.saveState, 'saving')
  await doc.flush()
  assert.equal(doc.saveState, 'saved')
  doc.destroy()
  const reopened = new GraphDocument(id)
  await reopened.open()
  assert.equal(reopened.read().items[reopened.read().nodes[node].itemId].title, '持久化测试')
  assert.equal(listVersions(reopened).length, 1)
  reopened.destroy()
})

test('failed writes retain edits and succeed on retry', async () => {
  const doc = new GraphDocument(crypto.randomUUID())
  await doc.open()
  const original = IDBDatabase.prototype.transaction
  IDBDatabase.prototype.transaction = function (...args: Parameters<typeof original>) {
    if (args[1] === 'readwrite') throw new DOMException('Full', 'QuotaExceededError')
    return original.apply(this, args)
  }
  try {
    doc.edit((graph) => addNode(graph, '不能丢失'))
    await assert.rejects(doc.flush())
    assert.equal(doc.saveState, 'error')
    assert.equal(Object.keys(doc.read().nodes).length, 1)
  } finally { IDBDatabase.prototype.transaction = original }
  await doc.flush()
  assert.equal(doc.saveState, 'saved')
  doc.destroy()
})

test('automatic versions are bounded without removing manual checkpoints', () => {
  const doc = new GraphDocument('history-test')
  saveVersion(doc, '手动')
  for (let index = 0; index < 25; index++) saveVersion(doc, '自动', true)
  assert.equal(listVersions(doc).length, 21)
  assert.equal(listVersions(doc).filter((version) => !version.automatic).length, 1)
  doc.destroy()
})

test('workspace restore remaps cross-graph links without mutating the archive', () => {
  const a = new GraphDocument('a')
  const b = new GraphDocument('b')
  const source = a.edit((graph) => addNode(graph, '来源'))
  const target = b.edit((graph) => addNode(graph, '目标'))
  a.updateItem(a.read().nodes[source].itemId, { link: { graphId: 'b', nodeId: target } })
  const archive = readBackup(JSON.stringify({ format: 'zhizhi-workspace', version: 1, graphs: [a.read(), b.read()] }))
  const copies = restoreCopies(archive)
  assert.equal(copies[0].items[copies[0].nodes[source].itemId].link?.graphId, copies[1].id)
  assert.equal(archive[0].id, 'a')
  assert.throws(() => readBackup(JSON.stringify({ format: 'zhizhi-workspace', version: 1, graphs: [a.read(), a.read()] })))
  a.destroy(); b.destroy()
})
