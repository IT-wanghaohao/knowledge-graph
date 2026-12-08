import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

// Verify the new controls through persisted content and real exported files.
test('templates, layer browsing, directions and embedded pictures work together', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '新建图谱', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /项目计划/ }).click()
  await dialog.getByLabel('图谱名称').fill('图片项目')
  await dialog.getByRole('button', { name: '确定', exact: true }).click()
  await expect(dialog).toBeHidden()
  const menu = page.locator('.browse-menu')
  await menu.locator('summary').click()
  await menu.getByRole('button', { name: '1 层', exact: true }).click()
  await expect(page.locator('.map-card')).toHaveCount(1)
  await menu.getByLabel('排版方向').selectOption('down')
  await menu.getByRole('button', { name: '展开全部', exact: true }).click()
  await expect.poll(() => page.locator('.map-card').count()).toBeGreaterThan(1)
  await menu.locator('summary').click()
  await page.locator('.map-card').filter({ hasText: '图片项目' }).click()
  const picture = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 240; canvas.height = 120
    const context = canvas.getContext('2d')!
    context.fillStyle = '#8b7caf'; context.fillRect(0, 0, 240, 120)
    return canvas.toDataURL().split(',')[1]
  })
  await page.getByLabel('节点图片', { exact: true }).setInputFiles({
    name: 'pixel.png', mimeType: 'image/png',
    buffer: Buffer.from(picture, 'base64'),
  })
  await expect(page.getByAltText('节点图片预览')).toBeVisible()
  await expect(page.locator('.map-card img.node-image')).toBeVisible()
  await page.screenshot({ path: '.local-test/extended-graph.png', animations: 'disabled' })
  await page.getByRole('button', { name: '导出', exact: true }).click()
  await dialog.getByRole('combobox', { name: '格式', exact: true }).selectOption('svg')
  await expect(dialog.locator('.export-estimate')).toContainText('节点')
  const downloading = page.waitForEvent('download')
  await dialog.getByRole('button', { name: '下载', exact: true }).click()
  const downloaded = await downloading
  const svg = await readFile((await downloaded.path())!, 'utf8')
  expect(svg).toContain('<image')
  expect(svg).toContain('data:image/webp;base64,')
  await page.reload()
  await page.locator('.browse-menu summary').click()
  await expect(page.getByLabel('排版方向')).toHaveValue('down')
  await expect(page.locator('.map-card img.node-image')).toBeVisible()
})

// Exercise both root handles, explicit side changes and persisted layout through the UI.
test('two-sided layout allows manual branch placement and survives reload', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '新建图谱', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /项目计划/ }).click()
  await dialog.getByLabel('图谱名称').fill('左右项目')
  await dialog.getByRole('button', { name: '确定', exact: true }).click()
  await expect(dialog).toBeHidden()
  const menu = page.locator('.browse-menu')
  await menu.locator('summary').click()
  await menu.getByLabel('排版方向').selectOption('both')
  await menu.locator('summary').click()
  const root = page.locator('.map-card').filter({ hasText: '左右项目' })
  await expect(root).toBeVisible()
  const rootId = await root.getAttribute('data-placement')
  const nodes = page.locator('.map-card')
  const branch = nodes.filter({ hasText: '目标与范围' })
  await expect(branch).toBeVisible()
  const branchId = await branch.getAttribute('data-placement')
  await branch.click()
  await menu.locator('summary').click()
  await menu.getByLabel('一级分支方向').selectOption('left')
  await menu.locator('summary').click()
  const isLeft = async () => {
    const a = await page.locator('[data-placement="' + rootId + '"]').boundingBox()
    const b = await page.locator('[data-placement="' + branchId + '"]').boundingBox()
    return !!a && !!b && b.x + b.width < a.x
  }
  await expect.poll(isLeft).toBe(true)
  const edge = page.locator('.vue-flow__edge[data-id="tree:' + branchId + '"] path').first()
  const pointsLeft = () => edge.evaluate(element => {
    const path = element as SVGPathElement
    return path.getPointAtLength(0).x > path.getPointAtLength(path.getTotalLength()).x
  })
  await expect.poll(pointsLeft).toBe(true)
  await page.reload()
  await expect.poll(isLeft).toBe(true)
  await page.getByRole('button', { name: /定位/ }).click()
  await menu.locator('summary').click()
  await expect(menu.getByLabel('一级分支方向')).toHaveValue('left')
  await menu.getByLabel('一级分支方向').selectOption('right')
  await menu.locator('summary').click()
  await expect.poll(async () => {
    const a = await root.boundingBox(), b = await branch.boundingBox()
    const child = await nodes.filter({ hasText: '成功标准' }).boundingBox()
    return !!a && !!b && !!child && b.x > a.x + a.width && child.x > b.x + b.width
  }).toBe(true)
  await expect.poll(pointsLeft).toBe(false)
  await page.screenshot({ path: '.local-test/two-sided.png', animations: 'disabled' })
})
