import assert from 'node:assert/strict'
import test from 'node:test'
import { createGraph } from '../src/graph/model.ts'
import { addNode } from '../src/graph/edit.ts'
import { incomingLinks, searchKnowledge, selectionRoots } from '../src/graph/knowledge.ts'

// Search must include notes/tags while preserving each placement's navigation path.
test('search finds content across graphs and returns hierarchy paths', () => {
  const first = createGraph('研究'), second = createGraph('阅读')
  const parent = addNode(first, '主题'), child = addNode(first, '文章', parent)
  first.items[first.nodes[child].itemId].note = 'Vector indexing'
  first.items[first.nodes[child].itemId].tags = ['待整理']
  const other = addNode(second, 'Vector 入门')
  assert.equal(searchKnowledge([first, second], 'vector').length, 2)
  const result = searchKnowledge([first, second], 'VECTOR 待整理')
  assert.equal(result[0].nodeId, child)
  assert.equal(result[0].path, '主题')
  assert.equal(searchKnowledge([second], 'vector')[0].nodeId, other)
  assert.deepEqual(searchKnowledge([first], '   '), [])
})

test('backlinks distinguish aliases and cross-graph incoming links', () => {
  const target = createGraph('目标'), source = createGraph('来源')
  const node = addNode(target, '知识'), alias = addNode(target, '', null, target.nodes[node].itemId)
  const reference = addNode(source, '参考')
  source.items[source.nodes[reference].itemId].link = { graphId: target.id, nodeId: node }
  const results = incomingLinks([target, source], target, node)
  assert.deepEqual(results.map(result => [result.nodeId, result.kind]), [[alias, 'alias'], [reference, 'link']])
  assert.deepEqual(incomingLinks([target], target, 'missing'), [])
})

test('group movement skips selected descendants and stale IDs', () => {
  const graph = createGraph('图谱')
  const parent = addNode(graph, '父'), child = addNode(graph, '子', parent), other = addNode(graph, '其他')
  assert.deepEqual(selectionRoots(graph, new Set([child, other, parent, 'missing'])), [other, parent])
})
