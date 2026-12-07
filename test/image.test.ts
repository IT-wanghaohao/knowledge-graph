import assert from 'node:assert/strict'
import test from 'node:test'
import { createGraph } from '../src/graph/model.ts'
import { addNode } from '../src/graph/edit.ts'
import { renderSvg } from '../src/graph/image.ts'

// Exported files must retain descendants without allowing titles to become SVG markup.
test('SVG preserves branch descendants and escapes user content', async () => {
  const graph = createGraph('导出')
  const root = addNode(graph, '<script>alert("x")</script>')
  addNode(graph, '子节点 & 内容', root)
  addNode(graph, '不属于分支')
  const blob = renderSvg(graph, root)
  const svg = await blob.text()
  assert.equal(blob.type, 'image/svg+xml;charset=utf-8')
  assert.ok(svg.includes('&lt;script&gt;'))
  assert.ok(svg.includes('子节点 &amp; 内容'))
  assert.ok(svg.includes('<path'))
  assert.ok(!svg.includes('<script>'))
  assert.ok(!svg.includes('不属于分支'))
  assert.throws(() => renderSvg(createGraph('空')), /没有可以导出的节点/)
})
