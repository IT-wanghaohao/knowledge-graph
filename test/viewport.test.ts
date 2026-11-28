import { test } from 'node:test'
import assert from 'node:assert/strict'
import { viewportElements } from '../src/graph/viewport.ts'

test('culling retains crossing connections and their offscreen endpoints', () => {
  const nodes = [
    { id: 'left', position: { x: -500, y: 30 }, width: 100, height: 60 },
    { id: 'right', position: { x: 500, y: 30 }, width: 100, height: 60 },
    { id: 'far', position: { x: 5000, y: 5000 }, width: 100, height: 60 },
  ]
  const crossing = { source: 'left', target: 'right' }
  const result = viewportElements(nodes, [crossing], { x: 0, y: 0, width: 200, height: 200 })
  assert.deepEqual(result.nodes.map(node => node.id), ['left', 'right'])
  assert.deepEqual(result.edges, [crossing])
  assert.equal(result.nodes[0], nodes[0])
})

test('partial cards remain visible and dangling connections are ignored', () => {
  const nodes = [{ id: 'edge', position: { x: -90, y: -50 }, width: 100, height: 60 }]
  const result = viewportElements(nodes, [{ source: 'edge', target: 'missing' }], { x: 0, y: 0, width: 200, height: 200 })
  assert.equal(result.nodes.length, 1)
  assert.equal(result.edges.length, 0)
})
