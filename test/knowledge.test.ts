import assert from 'node:assert/strict'
import test from 'node:test'
import { createGraph } from '../src/graph/model.ts'
import { addNode } from '../src/graph/edit.ts'
import { indexGraph, incomingLinks, searchKnowledge, searchKnowledgePage, selectionRoots } from '../src/graph/knowledge.ts'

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

// A capped search must retain the full count, including aliases and other graphs.
test('bounded search preserves totals, ordering and current content', () => {
  const first = createGraph('一'), second = createGraph('二')
  const parent = addNode(first, '匹配'), child = addNode(first, '匹配子节点', parent)
  addNode(first, '', null, first.nodes[child].itemId)
  addNode(second, '匹配')
  const page = searchKnowledgePage([first, second], '匹配', 2)
  assert.equal(page.total, 4)
  assert.deepEqual(page.results.map(result => result.nodeId), [parent, child])
  assert.equal(page.results[1].path, '匹配')
  assert.deepEqual(searchKnowledgePage([first, second], '匹配', 0), { results: [], total: 4 })
  assert.deepEqual(searchKnowledgePage([first], '  '), { results: [], total: 0 })
  first.items[first.nodes[child].itemId].title = '已修改'
  assert.equal(searchKnowledgePage([first, second], '匹配').total, 2)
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

// Lightweight entries must preserve search and references while dropping rendering data.
test('search index preserves results without retaining full graph records', () => {
  const graph = createGraph('索引')
  const root = addNode(graph, '根'), child = addNode(graph, '目标', root)
  graph.nodes[child].position = { x: 200, y: 400 }
  graph.items[graph.nodes[child].itemId].background = '#ffffff'
  const indexed = indexGraph(graph)
  assert.deepEqual(searchKnowledge([indexed], '目标'), searchKnowledge([graph], '目标'))
  assert.equal('edges' in indexed, false)
  assert.equal('position' in indexed.nodes[child], false)
  assert.equal('background' in indexed.items[graph.nodes[child].itemId], false)
  graph.items[graph.nodes[child].itemId].tags.push('新标签')
  assert.deepEqual(indexed.items[graph.nodes[child].itemId].tags, [])
})
