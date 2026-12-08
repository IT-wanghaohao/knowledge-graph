import { writeFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { layoutGraph } from '../../src/graph/layout.ts'
import { createGraph } from '../../src/graph/model.ts'

// Exercise actual import, persistence and navigation rather than a synthetic render loop.
test('ten thousand nodes remain searchable and outline rendering stays bounded', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  const graph = createGraph('万节点性能验证')
  for (let i = 0; i < 10_000; i++) {
    const id = `n${i}`
    graph.items[id] = { id, title: `性能节点 ${i}`, note: '', url: '', tags: [] }
    graph.nodes[id] = { id, itemId: id, parentId: i % 100 === 0 ? null : `n${Math.floor(i / 100) * 100}`, order: i }
  }
  await page.goto('/')
  await page.getByRole('button', { name: '导入', exact: true }).click()
  await page.getByLabel('或粘贴 JSON、Markdown 大纲或缩进文本').fill(JSON.stringify(graph))
  const started = Date.now()
  await page.getByRole('button', { name: '确定', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.locator('.statusbar')).toContainText('10000 个节点')
  const importedMs = Date.now() - started
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await page.getByLabel('搜索关键词').fill('性能节点 9999')
  const searchStarted = Date.now()
  await page.getByRole('option').filter({ hasText: '性能节点 9999' }).click()
  await expect(page.locator('[data-placement="n9999"]')).toBeVisible()
  const searchMs = Date.now() - searchStarted
  const canvasNodes = await page.locator('.vue-flow__node').count()
  expect(canvasNodes).toBeLessThan(300)
  await expect(page.locator('.vue-flow__edge').first()).toBeVisible()
  await page.getByRole('button', { name: '小地图', exact: true }).click()
  await expect(page.locator('.canvas-overview canvas')).toBeVisible()
  await page.screenshot({ path: '.local-test/large-canvas.png', animations: 'disabled' })
  // Full fit must not mount the whole document; a marker opens the correct editable card.
  await page.getByRole('button', { name: '查看全图', exact: true }).click()
  await expect(page.getByLabel('图谱全局概览')).toBeVisible()
  await expect(page.locator('.vue-flow__node')).toHaveCount(0)
  await expect.poll(async () => Number((await page.getByLabel('恢复 100% 缩放').innerText()).replace('%', ''))).toBeLessThan(16)
  await page.screenshot({ path: '.local-test/large-overview.png' })
  await expect.poll(() => page.evaluate(id => JSON.parse(sessionStorage.getItem('knowledge-graph:view:' + id) ?? '{}').viewport?.zoom ?? 1, graph.id)).toBeLessThan(0.16)
  const viewport = await page.evaluate(id => JSON.parse(sessionStorage.getItem('knowledge-graph:view:' + id)!).viewport, graph.id)
  const stage = (await page.getByLabel('图谱画布', { exact: true }).boundingBox())!
  const entry = layoutGraph(graph, new Set()).find(node => node.id === 'n0')!
  await page.mouse.dblclick(stage.x + viewport.x + (entry.position.x + entry.width / 2) * viewport.zoom,
    stage.y + viewport.y + (entry.position.y + entry.height / 2) * viewport.zoom)
  await expect(page.getByLabel('图谱全局概览')).toBeHidden()
  await expect(page.locator('[data-placement="n0"]')).toBeVisible()
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await page.getByLabel('搜索关键词').fill('性能节点 9999')
  await page.getByRole('option').filter({ hasText: '性能节点 9999' }).click()
  const card = page.locator('[data-placement="n9999"]')
  const beforeDrag = (await card.boundingBox())!
  await page.mouse.move(beforeDrag.x + 35, beforeDrag.y + 20)
  await page.mouse.down()
  await page.mouse.move(beforeDrag.x + 65, beforeDrag.y + 20, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => (await card.boundingBox())!.x - beforeDrag.x).toBeGreaterThan(15)
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect.poll(async () => Math.round((await card.boundingBox())!.x - beforeDrag.x)).toBe(0)
  await page.locator('#node-title').fill('万节点编辑验证')
  await page.locator('#node-title').press('Tab')
  await expect(page.locator('[data-placement="n9999"]')).toContainText('万节点编辑验证')
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(page.locator('[data-placement="n9999"]')).toContainText('性能节点 9999')
  await page.getByRole('button', { name: '大纲', exact: true }).click()
  await expect(page.getByRole('region', { name: '图谱大纲' })).toBeVisible()
  const outlineRows = await page.locator('.outline-row').count()

  expect(outlineRows).toBeLessThan(100)
  await page.screenshot({ path: '.local-test/large-outline.png' })
  await expect(page.getByText('已保存到本地', { exact: true })).toBeVisible()
  const reloadStarted = Date.now()
  await page.reload()
  await expect(page.locator('.statusbar')).toContainText('10000 个节点')
  await expect(page.getByRole('region', { name: '图谱大纲' })).toBeVisible()
  await page.getByRole('button', { name: '图谱', exact: true }).click()
  await expect(page.locator('.vue-flow__node').first()).toBeVisible()
  const metrics = JSON.stringify({ importedMs, searchMs, reloadMs: Date.now() - reloadStarted, canvasNodes, outlineRows }, null, 2)
  await testInfo.attach('performance', { body: metrics, contentType: 'application/json' })
  await writeFile('.local-test/large-graph-metrics.json', metrics)
})
