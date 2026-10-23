/** 使用独立项目与本地假数据验收微信界面，绝不连接正式餐桌。 */
const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const assert = require('node:assert/strict')
const net = require('node:net')
const { spawn } = require('node:child_process')
const automator = require(process.env.AUTOMATOR_MODULE || 'miniprogram-automator')
const { createServer } = require('../server/index.js')
const { createSpace, execute } = require('../server/lib/index.js')
const { sampleDishes } = require('../server/lib/fixtures.js')
const { actorIdFromOpenId } = require('../server/auth.js')
const root = path.resolve(__dirname, '..')
const fixtureRoot = process.env.UX_FIXTURE_DIR || path.join(os.tmpdir(), 'meiwei-ux-' + Date.now())
const output = process.env.UX_OUTPUT_DIR || path.join(os.tmpdir(), 'meiwei-ux-evidence')
const cli = process.env.WECHAT_CLI || 'D:/Program Files (x86)/Tencent/微信web开发者工具/cli.bat'
let mini, server, cliProcess, projectPath
const log = []
async function bounded(promise, label, ms = 20000) {
  let timer
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(label + '超时')), ms)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function waitFor(check, label, timeout = 30000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    const value = await bounded(check(), label)
    if (value) return value
    await delay(300)
  }
  throw new Error('等待超时：' + label)
}
async function main() {
  await fs.mkdir(fixtureRoot, { recursive: true })
  await fs.mkdir(output, { recursive: true })
  await fs.rm(path.join(output, 'failure.log'), { force: true })
  await fs.rm(path.join(output, 'failure.png'), { force: true })
  await fs.rm(path.join(output, 'report.json'), { force: true })
  const app = createServer({
    env: {
      WECHAT_APP_ID: 'wx' + '0'.repeat(16),
      WECHAT_APP_SECRET: 'ux-fixture',
      SESSION_SECRET: 'ux-local-fixture-secret-32-characters',
      DATA_DIR: path.join(fixtureRoot, 'data'),
      AI_API_KEY: 'fixture-only',
      AI_BASE_URL: 'https://fixture.invalid',
      AI_MODEL: 'fixture-model',
    },
    fetcher: async (url, options) => {
      if (String(url).includes('jscode2session'))
        return { ok: true, json: async () => ({ openid: 'ux-fixture-user' }) }
      const input = JSON.parse(options.body),
        context = JSON.parse(input.messages[1].content[0].text)
      const value =
        context.kind === 'meal.plan'
          ? {
              summary: '用家里的食材，做一餐家常饭',
              checks: [],
              dishes: context.candidates
                .slice(0, 3)
                .map((d) => ({ id: d.id, reason: '家人喜欢的家常菜' })),
            }
          : context.kind === 'recipe.draft'
            ? {
                summary: '配方已整理',
                checks: [],
                recipe: { ...sampleDishes()[1], name: '番茄炒蛋' },
              }
            : context.kind === 'stock.parse'
              ? {
                  summary: '找到两种食材',
                  checks: [],
                  items: [
                    { name: '番茄', unit: 'g' },
                    { name: '鸡蛋', qty: 6, unit: '个' },
                  ],
                }
              : { summary: '先准备食材，再按菜品步骤来', checks: [], guide: [] }
      if (context.kind === 'meal.plan' && !value.dishes.length)
        value.dishes = [
          { recipe: { ...sampleDishes()[1], name: '我们家的新菜' }, reason: '先试一道简单的菜' },
        ]
      return {
        ok: true,
        json: async () => ({ choices: [{ message: { content: JSON.stringify(value) } }] }),
      }
    },
  })
  server = app.server
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const api = 'http://127.0.0.1:' + server.address().port
  const actor = actorIdFromOpenId('ux-fixture-user'),
    other = 'b'.repeat(32)
  let s = createSpace('home-' + actor, '我们的餐桌', actor, '小禾')
  s.members.push({ id: other, name: '阿远', role: 'member', preferences: [], allergies: [] })
  s.dishes = sampleDishes().map((d) => ({ ...d, creatorId: actor, verified: true }))
  s.dishes.push(
    ...Array.from({ length: 14 }, (_, i) => ({
      ...s.dishes[i % s.dishes.length],
      id: 'extra-' + i,
      name:
        ['家常红烧肉', '蒜蓉西兰花', '番茄鸡蛋面', '清蒸鲈鱼'][i % 4] +
        (i > 3 ? '（家里的做法）' : ''),
      category: ['主菜', '配菜', '主食', '家常'][i % 4],
    }))
  )
  const env = { now: Date.now(), id: () => 'ux-meal', random: () => 0 }
  s = execute(
    s,
    actor,
    'meal.create',
    {
      name: '晚餐',
      date: new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10),
      diners: [actor, other],
      servings: 2,
      dishIds: [],
    },
    env
  ).space
  s = execute(
    s,
    other,
    'meal.choose',
    { mealId: 'ux-meal', dishId: s.dishes[0].id, selected: true },
    env
  ).space
  await app.store.create(s)
  const project = path.join(fixtureRoot, 'project')
  projectPath = project
  await fs.cp(path.join(root, 'dist/weapp'), path.join(project, 'miniprogram'), { recursive: true })
  const baseFile =
    JSON.parse(
      await fs.readFile(path.join(root, 'config/environment.local.json'), 'utf8').catch(() => '{}')
    ).apiBase ||
    process.env.TARO_APP_API_BASE ||
    ''
  let replacementCount = 0
  for (const f of await fs.readdir(path.join(project, 'miniprogram'))) {
    if (!f.endsWith('.js')) continue
    const file = path.join(project, 'miniprogram', f),
      source = await fs.readFile(file, 'utf8')
    if (baseFile && source.includes(baseFile.replace(/\/$/, ''))) replacementCount++
    await fs.writeFile(
      file,
      baseFile
        ? source.split(baseFile.replace(/\/$/, '')).join(api)
        : source.replace(/APP_API_BASE/g, JSON.stringify(api))
    )
  }
  assert.ok(replacementCount > 0, '未能替换 API 地址，停止启动隔离预览')
  await fs.writeFile(
    path.join(project, 'project.config.json'),
    JSON.stringify({
      appid: 'touristappid',
      projectname: 'meiwei-ux-fixture',
      compileType: 'miniprogram',
      miniprogramRoot: 'miniprogram/',
      setting: { urlCheck: false, es6: false, minified: false, enhance: false },
      libVersion:
        JSON.parse(await fs.readFile(path.join(root, 'project.config.json'), 'utf8')).libVersion ||
        '3.8.0',
    })
  )
  const probe = net.createServer()
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const port = Number(process.env.UX_AUTO_PORT || probe.address().port)
  console.log('微信自动化端口:', port)
  await new Promise((resolve) => probe.close(resolve))
  // 使用官方 cli.bat 中的同一 Node 入口，避免 cmd 对带空格/中文路径再次解析。
  cliProcess = spawn(
    path.join(path.dirname(cli), 'node.exe'),
    [
      path.join(path.dirname(cli), 'cli.js'),
      'auto',
      '--project',
      project,
      '--auto-port',
      String(port),
      '--trust-project',
    ],
    {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  )
  cliProcess.stdout.on('data', (data) => {
    log.push(String(data))
    process.stdout.write(data)
  })
  cliProcess.stderr.on('data', (data) => {
    log.push(String(data))
    process.stderr.write(data)
  })
  mini = await waitFor(
    async () => {
      try {
        return await automator.connect({ wsEndpoint: 'ws://127.0.0.1:' + port })
      } catch {
        return null
      }
    },
    '微信自动化连接',
    50000
  )
  mini.on('exception', (e) => console.log('小程序异常:', JSON.stringify(e)))
  await delay(5000)
  console.log('自动化已连接，初始化隔离会话')
  await bounded(mini.mockWxMethod('login', { code: 'ux-code' }), '模拟微信登录')
  await bounded(mini.callWxMethod('clearStorageSync'), '清理隔离草稿')
  await bounded(mini.reLaunch('/pages/index/index'), '打开首页')
  console.log('正在检查首页')
  await waitFor(async () => (await mini.currentPage())?.$('.home-heading'), '首页')
  await mini.screenshot({ path: path.join(output, '01-home.png') })
  console.log('首页已截图，检查连续选菜')
  let page = await mini.navigateTo('/pages/meal/index?mealId=ux-meal')
  await page.waitFor('.catalog-row')
  assert.ok((await page.$$('.catalog-category')).length >= 3)
  const buttons = await page.$$('.catalog-row .choose-button')
  await buttons[0].tap()
  await page.waitFor(500)
  await buttons[1].tap()
  await page.waitFor(500)
  assert.equal((await mini.currentPage()).path, 'pages/meal/index')
  assert.equal(await (await page.$('.basket-badge')).text(), '2')
  await mini.screenshot({ path: path.join(output, '02-catalog.png') })
  console.log('检查滚动与搜索恢复')
  const categories = await page.$$('.catalog-category')
  await categories[1].tap()
  await page.waitFor(500)
  const readScroll = async () =>
    Number((await bounded((await page.$('.catalog-group')).offset(), '读取分组位置', 5000)).top)
  const previousScroll = Number(await readScroll())
  assert.ok(previousScroll < 0, '点击分类定位对应分组')
  const previousCategory = await (await page.$('.catalog-category.active')).text()
  const search = await page.$('.search-box input')
  await search.input('番茄')
  await page.waitFor(300)
  assert.equal(await page.$('.catalog-sidebar'), null, '搜索结果使用全宽')
  const searchCount = (await page.$$('.catalog-row')).length
  console.log('搜索结果已就绪，打开详情')
  await bounded((await page.$('.catalog-copy')).tap(), '点击菜品详情', 8000)
  await waitFor(async () => (await mini.currentPage()).$('.detail-actions'), '菜品详情')
  console.log('详情已打开，返回列表')
  await bounded(mini.native().navigateLeft(), '点击原生返回', 8000)
  await waitFor(
    async () => (await mini.currentPage()).path === 'pages/meal/index',
    '原生返回选菜页',
    8000
  )
  page = await mini.currentPage()
  console.log('已返回选菜页，检查搜索内容')
  assert.equal(await (await page.$('.search-box input')).value(), '番茄')
  assert.equal((await page.$$('.catalog-row')).length, searchCount)
  console.log('已返回列表，恢复分类位置')
  await (await page.$('.search-clear')).tap()
  await page.waitFor(400)
  assert.ok(Math.abs(Number(await readScroll()) - previousScroll) < 4, '清除搜索恢复位置')
  assert.equal(await (await page.$('.catalog-category.active')).text(), previousCategory)
  console.log('分类位置已恢复，检查共享清单')
  await (await page.$('.meal-basket-fab')).tap()
  await page.waitFor('.basket-item')
  assert.equal((await page.$$('.basket-item')).length, 2)
  const sharedText = await (await page.$('.basket-list')).text()
  assert.ok(sharedText.includes('阿远') && sharedText.includes('小禾'))
  await mini.screenshot({ path: path.join(output, '03-basket.png') })
  await app.store.update(s.id, (current) =>
    execute(
      current,
      actor,
      'dish.archive',
      { id: s.dishes[0].id, revision: current.dishes[0].revision },
      env
    )
  )
  await waitFor(
    async () => (await (await page.$('.basket-list')).text()).includes('已归档'),
    '已选菜归档后保留可核对行',
    20000
  )
  assert.equal((await page.$$('.basket-item')).length, 2)
  await (await page.$('.basket-footer .danger-link')).tap()
  await waitFor(
    async () => (await app.store.get(s.id)).meals[0].selections[actor].length === 0,
    '清空本人的选择'
  )
  assert.deepEqual((await app.store.get(s.id)).meals[0].selections[other], [s.dishes[0].id])
  await waitFor(async () => (await page.$$('.basket-item')).length === 1, '保留家人选择')
  await (await page.$('.basket-header .icon-button')).tap()
  assert.equal(await (await page.$('.basket-badge')).text(), '1')
  await (await page.$('.catalog-category')).tap()
  await page.waitFor(300)
  const reselect = await page.$$('.catalog-row .choose-button')
  await reselect[0].tap()
  await page.waitFor(300)
  await reselect[1].tap()
  await page.waitFor(300)
  await (await page.$('.meal-basket-fab')).tap()
  const basketButtons = await page.$$('.basket-footer .primary')
  await basketButtons[0].tap()
  await page.waitFor(200)
  await (await page.$('.basket-item .choose-button')).tap()
  await page.waitFor(200)
  await (await page.$('.basket-footer .primary')).tap()
  await waitFor(
    async () => (await app.store.get(s.id)).meals[0].status === 'cooking',
    '确认最终菜单'
  )
  await mini.screenshot({ path: path.join(output, '04-confirmed.png') })
  page = await mini.navigateTo('/pages/cooking/index?mealId=ux-meal')
  await page.waitFor('.cooking-step')
  await (await page.$('.cooking-step')).tap()
  await mini.screenshot({ path: path.join(output, '05-cooking.png') })
  await mini.switchTab('/pages/inventory/index')
  await mini.screenshot({ path: path.join(output, '06-stock-empty.png') })
  page = await mini.navigateTo('/pages/capture/index?kind=stock')
  await page.waitFor('.capture-description')
  await mini.screenshot({ path: path.join(output, '07-capture.png') })
  await (await page.$('.capture-description')).input('番茄和鸡蛋')
  await (await page.$('.primary')).tap()
  await page.waitFor('.capture-result')
  const qty = await page.$('.capture-result .quantity-input')
  assert.equal(await qty.value(), '')
  await qty.input('500')
  await mini.screenshot({ path: path.join(output, '08-stock-confirm.png') })
  await (await page.$('.capture-result .stock-editor .primary')).tap()
  await waitFor(async () => (await app.store.get(s.id)).batches.length === 2, '批量入库')
  await app.store.update(s.id, (current) => ({
    space: { ...current, dishes: [], meals: [], wishes: {}, batches: [] },
  }))
  await mini.reLaunch('/pages/index/index')
  await waitFor(
    async () => (await mini.currentPage()).$('.assistant-dish'),
    '无菜谱 AI 搭配',
    35000
  )
  page = await mini.currentPage()
  await mini.screenshot({ path: path.join(output, '09-ai-cold-start.png') })
  await (await page.$('.assistant-panel .primary')).tap()
  await waitFor(async () => (await app.store.get(s.id)).meals.length === 1, '采用 AI 新菜')
  const after = await app.store.get(s.id)
  assert.equal(after.dishes.length, 0)
  assert.equal(after.meals[0].candidates.length, 1)
  const report = {
    ok: true,
    project,
    output,
    assertions: [
      '原生页面',
      '分类列表',
      '连续选择不跳页',
      '菜数角标',
      '同菜多人去重',
      '清空本人保留他人',
      '已选菜归档后可整理',
      '搜索全宽与详情返回',
      '清除搜索恢复滚动',
      '展开清单',
      '确认菜单',
      '做饭步骤',
      '未知数量留空',
      '批量入库',
      '无菜谱 AI 搭配',
      '新菜仅留本餐',
    ],
  }
  await fs.writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report))
}
bounded(main(), '微信交互验收', 180000)
  .catch(async (e) => {
    console.error(e.message)
    if (mini)
      await bounded(
        mini.screenshot({ path: path.join(output, 'failure.png') }),
        '失败截图',
        5000
      ).catch(() => {})
    await fs.mkdir(output, { recursive: true })
    await fs.writeFile(path.join(output, 'failure.log'), e.stack + '\n' + log.join(''))
    process.exitCode = 1
  })
  .finally(async () => {
    if (mini) {
      await mini.disconnect().catch(() => {})
    }
    if (projectPath)
      await bounded(
        new Promise((resolve) => {
          const close = spawn(
            path.join(path.dirname(cli), 'node.exe'),
            [path.join(path.dirname(cli), 'cli.js'), 'close', '--project', projectPath],
            { windowsHide: true, stdio: 'ignore' }
          )
          close.once('exit', resolve)
          close.once('error', resolve)
        }),
        '关闭隔离项目',
        8000
      ).catch(() => {})
    if (server) {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    }
    if (cliProcess) cliProcess.kill()
  })
