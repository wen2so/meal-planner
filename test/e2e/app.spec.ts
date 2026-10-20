import { test, expect, Page } from '@playwright/test'

async function open(page: Page) {
  await page.route('https://api.open-meteo.com/**', (route) =>
    route.fulfill({ json: { current: { temperature_2m: 22, weather_code: 3 } } })
  )
  await page.goto('/')
  await expect(page.locator('.brand')).toContainText('美味予你')
  expect(
    await page
      .locator('.page-title')
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  ).toBeLessThan(34)
}
async function confirmModal(page: Page) {
  await page.getByText('确定', { exact: true }).last().click()
}
function field(page: Page, label: string) {
  return page.locator('.field').filter({ hasText: label }).locator('input,textarea').first()
}
async function submit(page: Page) {
  await page.locator('.sheet .primary').click()
}
async function readSession(page: Page) {
  return page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('meiwei-yuni.session.v1') || 'null')
    return raw?.data?.schema ? raw.data : raw
  })
}

test('recommend → collaborative dinner → groceries → actual consumption persists after reload', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await open(page)
  await page.locator('.hero').click()
  await expect(page.getByText('这一餐，刚刚好', { exact: true })).toBeVisible()
  await page.getByText('用这份搭配发起晚餐', { exact: true }).click()
  await page.getByText('确认今晚菜单', { exact: true }).click()
  await confirmModal(page)
  const before = await readSession(page)
  expect(before.spaces[0].batches.find((b: { id: string }) => b.id === 'salmon').qty).toBe(250)
  await page.getByText('做完了，核对食材消耗', { exact: true }).click()
  await page.getByText('确认消耗，完成这一餐', { exact: true }).click()
  await expect(page.locator('.warm-card')).toContainText('库存不足')
  await page.getByText('登记实际采购，再回来确认 ›', { exact: true }).click()
  const count = await page.locator('.check-square').count()
  expect(count).toBeGreaterThan(0)
  for (let i = 0; i < count; i++) await page.locator('.check-square').nth(i).click()
  await page.locator('.primary').filter({ hasText: '确认已购并入库' }).click()
  await expect(page.getByText('家里已经备齐，放心开饭', { exact: true })).toBeVisible()
  await page.getByText('返回我的小冰箱 ›', { exact: true }).click()
  await page.locator('.tab-button').nth(2).click()
  await page.getByText('做完了，核对食材消耗', { exact: true }).click()
  await page.getByText('确认消耗，完成这一餐', { exact: true }).click()
  await expect(page.getByText('今晚，吃得很开心', { exact: true })).toBeVisible()
  const done = await readSession(page)
  expect(done.spaces[0].meals[0].status).toBe('completed')
  expect(
    done.spaces[0].batches
      .filter((b: { name: string }) => b.name === '三文鱼')
      .reduce((n: number, b: { qty: number }) => n + b.qty, 0)
  ).toBe(0)
  await page.getByText('返回今天，下次再一起吃', { exact: true }).click()
  await page.reload()
  await expect(page.getByText('今晚的餐桌，圆满收尾', { exact: true })).toBeVisible()
  expect((await readSession(page)).spaces[0].movements).toHaveLength(
    done.spaces[0].movements.length
  )
  expect(errors).toEqual([])
})

test('manual recipes can be edited, searched, wished for and archived', async ({ page }) => {
  await open(page)
  await page.locator('.tab-button').nth(1).click()
  await page.getByText('＋ 手动录入一道菜', { exact: true }).click()
  await field(page, '菜品名称').fill('番茄炒蛋')
  await field(page, '食材与用量').fill('番茄 300 g\n鸡蛋 3 个')
  await field(page, '做法（每行一步）').fill('炒熟鸡蛋\n加入番茄，炒熟后装盘')
  await submit(page)
  await expect(page.locator('.dish-card')).toHaveCount(5)
  await page.locator('.search-box input').fill('番茄炒蛋')
  await expect(page.locator('.dish-card')).toHaveCount(1)
  await page.locator('.dish-card .wish-button').click()
  await page.locator('.dish-name').click()
  await page.getByText('编辑这道拿手菜', { exact: true }).click()
  await field(page, '菜品名称').fill('少盐番茄炒蛋')
  await submit(page)
  await expect(page.getByText('少盐番茄炒蛋', { exact: true })).toBeVisible()
  await page.getByText('归档这道菜', { exact: true }).click()
  await confirmModal(page)
  await expect(page.locator('.dish-card')).toHaveCount(4)
})

test('sample photo recognition remains a draft until user edits and confirms', async ({ page }) => {
  await open(page)
  await page.locator('.quick-tile').first().click()
  await page.getByText('体验示例识别结果', { exact: true }).click()
  await page.getByText('编辑初稿并确认保存', { exact: true }).click()
  await field(page, '菜品名称').fill('阿远的少油三文鱼')
  expect((await readSession(page)).spaces[0].dishes).toHaveLength(4)
  await submit(page)
  await expect(page.locator('.dish-card')).toHaveCount(5)
  const d = (await readSession(page)).spaces[0].dishes.find(
    (d: { name: string }) => d.name === '阿远的少油三文鱼'
  )
  expect(d.verified).toBe(false)
})

test('member switching isolates preferences and removes management controls', async ({ page }) => {
  await open(page)
  await page.locator('.brand').click()
  await page.locator('.member-card').filter({ hasText: '阿远' }).locator('.icon-button').click()
  await expect(page.getByText('阿远（当前）', { exact: true })).toBeVisible()
  await expect(page.getByText('邀请成员 ＋', { exact: true })).toHaveCount(0)
  await page.getByText('编辑我的口味与饮食禁忌', { exact: true }).click()
  await field(page, '明确禁忌').fill('鱼类')
  await submit(page)
  await page.locator('.brand').click()
  await page.locator('.hero').click()
  await expect(page.getByText('香煎三文鱼拼盘', { exact: true })).toHaveCount(0)
  expect(
    (await readSession(page)).spaces[0].members.find((m: { id: string }) => m.id === 'local-me')
      .allergies
  ).toEqual([])
})

test('wheel chooses an eligible dish and only adds it after confirmation', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await open(page)
  await page.locator('.quick-tile').nth(2).click()
  await page.getByText('开始抽一道菜', { exact: true }).click()
  await expect(page.getByText('加入今晚菜单', { exact: true })).toBeVisible({ timeout: 10000 })
  expect((await readSession(page)).spaces[0].meals).toHaveLength(0)
  await page.getByText('加入今晚菜单', { exact: true }).click()
  expect((await readSession(page)).spaces[0].meals[0].selections['local-me']).toHaveLength(1)
  expect(errors).toEqual([])
})

test('own photo can be selected and is labelled manual input without a model', async ({ page }) => {
  await open(page)
  await page.locator('.quick-tile').first().click()
  const chooser = page.waitForEvent('filechooser')
  await page.locator('.camera-frame').click()
  await (await chooser).setFiles('src/assets/salad.jpg')
  await page.getByText('使用这张照片，人工核对录入', { exact: true }).click()
  await expect(page.getByText('人工填写', { exact: true })).toBeVisible()
  expect((await readSession(page)).spaces[0].dishes).toHaveLength(4)
  await page.getByText('编辑初稿并确认保存', { exact: true }).click()
  await field(page, '菜品名称').fill('实拍三文鱼拼盘')
  await field(page, '食材与用量').fill('三文鱼 300 g')
  await submit(page)
  await expect(page.locator('.dish-card')).toHaveCount(5)
  await page.reload()
  const dish = (await readSession(page)).spaces[0].dishes.find(
    (d: { name: string }) => d.name === '实拍三文鱼拼盘'
  )
  expect(dish.photo).toMatch(/^data:image\/jpeg;base64,/)
})

test('corrupt local data is preserved and shows recovery options', async ({ page }) => {
  await open(page)
  await page.evaluate(() =>
    localStorage.setItem('meiwei-yuni.session.v1', JSON.stringify({ schema: 99, keep: 'original' }))
  )
  await page.reload()
  await expect(page.getByText('暂时无法打开这份数据', { exact: true })).toBeVisible()
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('meiwei-yuni.session.v1')!))
  ).toEqual({ schema: 99, keep: 'original' })
})

test('weather failure preserves useful season and inventory recommendations', async ({ page }) => {
  await page.route('https://api.open-meteo.com/**', (route) => route.abort())
  await page.goto('/')
  await expect(page.getByText('杭州 · 按季节推荐', { exact: true })).toBeVisible()
  await page.locator('.hero').click()
  await expect(page.locator('.meal-dish')).toHaveCount(3)
  await expect(page.getByText('杭州 · 天气暂不可用', { exact: true })).toBeVisible()
})

test('small phones and desktop keep the navigation and wheel within the screen', async ({
  page,
}) => {
  await open(page)
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await page.waitForTimeout(150)
    const bounds = await page
      .locator('.app-shell')
      .evaluate((el) => ({ width: el.getBoundingClientRect().width, scroll: el.scrollWidth }))
    expect(bounds.width).toBeLessThanOrEqual(Math.min(width, 480) + 2)
    expect(bounds.scroll).toBeLessThanOrEqual(Math.min(width, 480) + 2)
  }
  await page.setViewportSize({ width: 320, height: 844 })
  await page.locator('.quick-tile').nth(2).click()
  await expect(page.locator('.wheel-shell')).toBeVisible()
  const rect = await page.locator('.wheel-shell').boundingBox()
  expect(rect!.x).toBeGreaterThanOrEqual(0)
  expect(rect!.x + rect!.width).toBeLessThanOrEqual(320)
})

test('ingredient photo entry waits for actual quantities and writes a stock batch after confirmation', async ({
  page,
}) => {
  await open(page)
  await page.locator('.quick-tile').first().click()
  await page.getByText('食材照片', { exact: true }).click()
  await page.getByText('体验示例识别结果', { exact: true }).click()
  await page.getByText('核对食材并入库', { exact: true }).click()
  const before = (await readSession(page)).spaces[0].batches.length
  await field(page, '食材名称').fill('番茄')
  await field(page, '实际余量').fill('200')
  expect((await readSession(page)).spaces[0].batches).toHaveLength(before)
  await submit(page)
  await expect(page.locator('.stock-row').filter({ hasText: '番茄' })).toBeVisible()
  expect((await readSession(page)).spaces[0].batches).toHaveLength(before + 1)
})
