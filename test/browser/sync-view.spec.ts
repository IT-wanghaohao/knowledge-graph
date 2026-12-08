import { test, expect } from '@playwright/test'

// Real tabs share IndexedDB and BroadcastChannel, while preserving independent navigation.
test('two windows synchronize edits and recycle-bin moves', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByText('9 个节点 · 0 条关系', { exact: true })).toBeVisible()
  const other = await context.newPage()
  await other.goto('/')
  await expect(other.getByText('9 个节点 · 0 条关系', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '节点', exact: true }).click()
  await expect(other.getByText('10 个节点 · 0 条关系', { exact: true })).toBeVisible()
  await other.getByRole('button', { name: '节点', exact: true }).click()
  await expect(page.getByText('11 个节点 · 0 条关系', { exact: true })).toBeVisible()
  await page.locator('.library-row').first().hover()
  await page.getByRole('button', { name: '删除图谱：我的知识花园', exact: true }).click()
  await page.getByRole('button', { name: '确认删除', exact: true }).click()
  await expect(other.locator('.library-open')).toHaveText(['未命名图谱'])
  await expect(other.getByText('0 个节点 · 0 条关系', { exact: true })).toBeVisible()
  await other.reload()
  await expect(other.locator('.library-open')).toHaveText(['未命名图谱'])
})

test('viewport and selection survive refresh', async ({ page }) => {
  await page.goto('/')
  const card = page.locator('.map-card').filter({ hasText: '学习笔记' }).first()
  await card.click()
  await page.getByRole('button', { name: '恢复 100% 缩放', exact: true }).click()
  await expect(page.getByRole('button', { name: '恢复 100% 缩放', exact: true })).toHaveText('100%')
  await expect.poll(() => page.evaluate(() => Object.keys(sessionStorage).some(key => key.startsWith('knowledge-graph:view:') && JSON.parse(sessionStorage.getItem(key)!).viewport?.zoom === 1))).toBe(true)
  await page.reload()
  await expect(page.getByRole('button', { name: '恢复 100% 缩放', exact: true })).toHaveText('100%')
  await expect(page.locator('.map-card.selected')).toContainText('学习笔记')
})
