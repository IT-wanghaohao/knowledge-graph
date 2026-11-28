import { test, expect, type Page } from '@playwright/test'
import { createGraph, type Graph } from '../../src/graph/model.ts'
import { addNode } from '../../src/graph/edit.ts'
import { exportJson } from '../../src/graph/formats.ts'

// Import real documents through the UI; browser contexts isolate all persisted data.
async function importGraph(page: Page, graph: Graph): Promise<void> {
  await page.getByRole('button', { name: '导入', exact: true }).click()
  await page.getByLabel('或粘贴 JSON、Markdown 大纲或缩进文本').fill(exportJson(graph))
  await page.getByRole('button', { name: '确定', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

test('small drags persist and selected branches move and undo together', async ({ page }) => {
  const graph = createGraph('移动测试')
  const first = addNode(graph, '节点甲'), second = addNode(graph, '节点乙')
  graph.nodes[first].position = { x: 0, y: 0 }
  graph.nodes[second].position = { x: 0, y: 140 }
  await page.goto('/')
  await importGraph(page, graph)
  const a = page.locator(`[data-placement="${first}"]`), b = page.locator(`[data-placement="${second}"]`)
  await a.click()
  const before = (await a.boundingBox())!
  await page.mouse.move(before.x + 35, before.y + 20)
  await page.mouse.down(); await page.mouse.move(before.x + 50, before.y + 20, { steps: 5 }); await page.mouse.up()
  // The 4px drag threshold consumes the first two 3px pointer steps.
  await expect.poll(async () => Math.round((await a.boundingBox())!.x - before.x)).toBe(9)
  const movedX = (await a.boundingBox())!.x
  await expect(page.getByText('已保存到本地', { exact: true })).toBeVisible()
  await page.reload()
  await expect.poll(async () => Math.round((await a.boundingBox())!.x)).toBe(Math.round(movedX))
  await a.click()
  await b.click({ modifiers: ['Control'] })
  await expect(page.getByText('已选 2 个节点', { exact: true })).toBeVisible()
  const startA = (await a.boundingBox())!, startB = (await b.boundingBox())!
  await page.mouse.move(startA.x + 35, startA.y + 20)
  await page.mouse.down(); await page.mouse.move(startA.x + 59, startA.y + 32, { steps: 6 }); await page.mouse.up()
  await expect.poll(async () => (await a.boundingBox())!.x - startA.x).toBeGreaterThan(10)
  const delta = Math.round((await a.boundingBox())!.x - startA.x)
  await expect.poll(async () => Math.round((await b.boundingBox())!.x - startB.x)).toBe(delta)
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect.poll(async () => Math.round((await b.boundingBox())!.x - startB.x)).toBe(0)
  await expect.poll(async () => Math.round((await a.boundingBox())!.x - startA.x)).toBe(0)
  // Shift-drag across both nodes replaces selection without panning the viewport.
  await page.getByRole('button', { name: '取消选择', exact: true }).click()
  await page.keyboard.down('Shift')
  await page.mouse.move(startB.x - 10, startA.y - 10)
  await page.mouse.down(); await page.mouse.move(startA.x + startA.width + 10, startB.y + startB.height + 10, { steps: 6 }); await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect(page.getByText('已选 2 个节点', { exact: true })).toBeVisible()
  await page.getByLabel('批量添加标签').fill('共同标签')
  await page.getByRole('button', { name: '添加标签', exact: true }).click()
  await a.click()
  await expect(page.getByPlaceholder('用逗号分隔标签')).toHaveValue('共同标签')
  await b.click()
  await expect(page.getByPlaceholder('用逗号分隔标签')).toHaveValue('共同标签')
})

test('global search navigates notes and tags across graphs and displays backlinks', async ({ page }) => {
  const target = createGraph('研究库'), source = createGraph('阅读库')
  const parent = addNode(target, '资料'), node = addNode(target, '向量文章', parent)
  target.items[target.nodes[node].itemId].note = '检索实验备注'
  target.items[target.nodes[node].itemId].tags = ['向量标签']
  const ref = addNode(source, '引用来源')
  source.items[source.nodes[ref].itemId].link = { graphId: target.id, nodeId: node }
  await page.goto('/')
  await importGraph(page, target); await importGraph(page, source)
  await page.keyboard.press('Control+k')
  await page.getByLabel('搜索全部图谱与命令').fill('检索实验备注 向量标签')
  const option = page.getByRole('option').filter({ hasText: '向量文章' })
  await expect(option).toContainText('研究库 / 资料')
  await page.screenshot({ path: '.local-test/global-search.png', fullPage: true })
  await option.click()
  await expect(page.locator('#node-title')).toHaveValue('向量文章')
  const backlink = page.locator('.backlinks button').filter({ hasText: '引用来源' })
  await expect(backlink).toContainText('阅读库')
  await backlink.click()
  await expect(page.locator('#node-title')).toHaveValue('引用来源')
  await page.locator('#node-title').focus()
  await page.keyboard.press('Control+,')
  await expect(page.getByRole('dialog', { name: '设置', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: '设置', exact: true })).toBeHidden()
  await page.keyboard.press('Control+k')
  await page.getByLabel('搜索全部图谱与命令').fill('打开设置')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: '设置', exact: true })).toBeVisible()
})

// Both deletion modes are reversible and keep their different hierarchy semantics.
test('batch deletion retains children or removes entire branches with one undo', async ({ page }) => {
  const graph = createGraph('批量删除')
  const a = addNode(graph, '父甲'), b = addNode(graph, '父乙')
  addNode(graph, '子甲', a); addNode(graph, '子乙', b)
  await page.goto('/')
  await importGraph(page, graph)
  await page.getByRole('button', { name: '大纲', exact: true }).click()
  const first = page.getByRole('button', { name: '父甲', exact: true }), second = page.getByRole('button', { name: '父乙', exact: true })
  await first.click(); await second.click({ modifiers: ['Control'] })
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: '删除节点，保留子节点', exact: true }).click()
  await expect(first).toBeHidden()
  await expect(page.getByRole('button', { name: '子甲', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '子乙', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await first.click(); await second.click({ modifiers: ['Control'] })
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: '删除分支', exact: true }).click()
  await expect(page.getByText('0 个节点 · 0 条关系', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(page.getByText('4 个节点 · 0 条关系', { exact: true })).toBeVisible()
})
