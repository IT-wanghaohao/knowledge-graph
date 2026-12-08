import assert from 'node:assert/strict'
import test from 'node:test'
import { createGraph } from '../src/graph/model.ts'
import { addNode } from '../src/graph/edit.ts'
import { layoutGraph } from '../src/graph/layout.ts'
import { exportJson, readJson } from '../src/graph/formats.ts'
import { imageMetrics, renderSvg } from '../src/graph/image.ts'
import { fromTemplate } from '../src/graph/templates.ts'
import { GraphDocument } from '../src/graph/document.ts'

// Direction changes must preserve readable cards and disjoint sibling rectangles.
test('all layout directions preserve hierarchy, spacing and folding', () => {
  const graph = createGraph('方向')
  const root = addNode(graph, 'root')
  const a = addNode(graph, 'a', root)
  addNode(graph, 'b', root)
  addNode(graph, 'child', a)
  graph.items[graph.nodes[a].itemId].image = 'data:image/png;base64,AAAA'
  for (const direction of ['right', 'left', 'down'] as const) {
    graph.direction = direction
    const nodes = layoutGraph(graph, new Set())
    const parent = nodes.find(n => n.id === root)!
    const child = nodes.find(n => n.id === a)!
    if (direction === 'right') assert.ok(child.position.x > parent.position.x + parent.width)
    if (direction === 'left') assert.ok(child.position.x + child.width < parent.position.x)
    if (direction === 'down') assert.ok(child.position.y > parent.position.y + parent.height)
    for (const x of nodes) for (const y of nodes) if (x.id !== y.id) {
      assert.ok(x.position.x + x.width <= y.position.x || y.position.x + y.width <= x.position.x || x.position.y + x.height <= y.position.y || y.position.y + y.height <= x.position.y)
    }
    assert.equal(layoutGraph(graph, new Set([root])).length, 1)
  }
})

test('images and direction survive JSON; unsafe external images are rejected', async () => {
  const graph = fromTemplate('project', '项目')!
  graph.direction = 'down'
  const item = Object.values(graph.items)[0]
  item.image = 'data:image/png;base64,AAAA'
  assert.deepEqual(readJson(exportJson(graph)), graph)
  const svg = await renderSvg(graph, undefined, { background: 'transparent' }).text()
  assert.ok(svg.includes('<image'))
  assert.ok(svg.includes(item.image))
  item.image = 'https://example.com/image.png'
  assert.throws(() => readJson(exportJson(graph)))
})

test('large raster exports stay within memory limits while SVG retains full dimensions', () => {
  const graph = createGraph('large')
  const root = addNode(graph, 'root')
  for (let i = 0; i < 1000; i++) addNode(graph, String(i), root)
  const metrics = imageMetrics(graph, undefined, { scale: 3 })
  assert.equal(metrics.count, 1001)
  assert.ok(metrics.reduced)
  assert.ok(Math.max(metrics.pixelWidth, metrics.pixelHeight) <= 8192)
  assert.ok(metrics.pixelWidth * metrics.pixelHeight <= 18_010_000)
  assert.ok(metrics.height > metrics.pixelHeight)
})

test('templates produce independent documents and layout direction is undoable', () => {
  const first = fromTemplate('reading', 'A')!
  const second = fromTemplate('reading', 'B')!
  assert.ok(Object.keys(first.nodes).every(id => !second.nodes[id]))
  assert.equal(fromTemplate('blank', 'blank'), undefined)
  const doc = new GraphDocument('direction')
  doc.edit(graph => { graph.direction = 'left' })
  assert.equal(doc.read().direction, 'left')
  doc.undo.undo()
  assert.equal(doc.read().direction, undefined)
  doc.undo.redo()
  assert.equal(doc.read().direction, 'left')
  doc.destroy()
})

// Opposite stacks must stay disjoint, persist explicit choices and ignore folded visibility.
test('two-sided branches inherit side and survive folding, serialization and undo', () => {
  const graph = createGraph('左右')
  graph.direction = 'both'
  const root = addNode(graph, 'root')
  const branches = Array.from({ length: 6 }, (_, i) => addNode(graph, 'branch ' + i, root))
  for (const branch of branches) for (let i = 0; i < 4; i++) addNode(graph, 'child ' + i, branch)
  const other = addNode(graph, 'another root')
  addNode(graph, 'another branch', other)
  graph.nodes[branches[0]].side = 'left'
  const layout = layoutGraph(graph, new Set())
  const byId = new Map(layout.map(node => [node.id, node]))
  for (const node of layout) {
    if (node.parentId) {
      const parent = byId.get(node.parentId)!
      assert.ok(node.direction === 'left' ? node.position.x + node.width < parent.position.x : node.position.x > parent.position.x + parent.width)
    }
    for (const other of layout) if (other.id !== node.id) assert.ok(node.position.x + node.width <= other.position.x || other.position.x + other.width <= node.position.x || node.position.y + node.height <= other.position.y || other.position.y + other.height <= node.position.y)
  }
  assert.equal(byId.get(branches[0])!.direction, 'left')
  const folded = layoutGraph(graph, new Set([branches[0]]))
  for (const node of folded) assert.equal(node.direction, byId.get(node.id)!.direction)
  for (const node of layoutGraph(graph, new Set(), branches[0])) assert.equal(node.direction, 'left')
  assert.deepEqual(readJson(exportJson(graph)), graph)
  const doc = new GraphDocument('both')
  doc.edit(draft => Object.assign(draft, { ...graph, id: draft.id }))
  doc.undo.stopCapturing()
  doc.edit(draft => { draft.nodes[branches[0]].side = 'right' })
  assert.equal(doc.read().nodes[branches[0]].side, 'right')
  doc.undo.undo()
  assert.equal(doc.read().nodes[branches[0]].side, 'left')
  doc.undo.redo()
  assert.equal(doc.read().nodes[branches[0]].side, 'right')
  doc.destroy()
})
