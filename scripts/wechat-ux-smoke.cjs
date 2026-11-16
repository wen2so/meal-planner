/** 使用独立项目与本地假数据验收微信界面，绝不连接正式餐桌。 */
const fs = require('node:fs/promises')
const { existsSync } = require('node:fs')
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
const cliCandidates = [
  'C:/Program Files (x86)/Tencent/微信web开发者工具/cli.bat',
  'D:/Program Files (x86)/Tencent/微信web开发者工具/cli.bat',
]
const cli = process.env.WECHAT_CLI || cliCandidates.find(existsSync) || cliCandidates[0]
let mini, server, cliProcess, projectPath
const log = []
// 新版工具以 Electron 运行 CLI；旧版可能仍自带 node.exe。
function cliCommand(args) {
  const directory = path.dirname(cli)
  const node = path.join(directory, 'node.exe')
  if (existsSync(node)) return { executable: node, args: [path.join(directory, 'cli.js'), ...args] }
  const electron = path.join(directory, '微信开发者工具.exe')
  const entry = path.join(directory, 'resources/app.asar.unpacked/js/common/cli/index.js')
  const bootstrap =
    "const e=process.argv[1],a=process.argv.slice(2).filter(function(x){return x!=='--electron'});if(!process.env.cwd)process.env.cwd=process.cwd();process.argv=[process.execPath,'--ms-enable-electron-run-as-node',e,'--electron'].concat(a);require(e)"
  if (!existsSync(electron) || !existsSync(entry))
    throw new Error('找不到微信开发者工具 CLI 运行文件')
  return { executable: electron, args: ['-e', bootstrap, entry, ...args] }
}
function spawnCli(args, options) {
  const command = cliCommand(args)
  return spawn(command.executable, command.args, {
    ...options,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  })
}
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
  // 使用开发者工具的 CLI 入口，避免 cmd 对带空格和中文的路径再次解析。
  cliProcess = spawnCli(
    ['auto', '--project', project, '--auto-port', String(port), '--trust-project'],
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
  await waitFor(async () => (await mini.currentPage())?.$('.home-intro'), '首页')
  await mini.screenshot({ path: path.join(output, '01-home.png') })
  console.log('首页已截图，检查连续选菜')
  let page = await mini.navigateTo('/pages/meal/index?mealId=ux-meal')
  await page.waitFor('.peach-dish-row')
  const buttons = await page.$$('.peach-dish-row .choose-button')
  await buttons[0].tap()
  await page.waitFor(500)
  await buttons[1].tap()
  await page.waitFor(500)
  assert.equal((await mini.currentPage()).path, 'pages/meal/index')
  assert.equal(await (await page.$('.basket-badge')).text(), '2')
  await mini.screenshot({ path: path.join(output, '02-catalog.png') })
  console.log('检查分类、标签与搜索组合')
  async function findButton(selector, label) {
    for (const button of await page.$$(selector)) {
      if ((await button.text()).includes(label)) return button
    }
    throw new Error(`找不到${label}按钮`)
  }
  await (await page.$('.peach-filter-button')).tap()
  await page.waitFor('.catalog-filter-sheet')
  await (await findButton('.catalog-filter-sheet .filter', '家常')).tap()
  await (await findButton('.catalog-filter-sheet .filter', '少油')).tap()
  await (await findButton('.catalog-filter-sheet .filter', '高蛋白')).tap()
  await page.waitFor(300)
  assert.equal(
    (await page.$$('.catalog-filter-sheet .filter.selected')).length,
    3,
    '可组合分类和多个标签'
  )
  await (await page.$('.catalog-filter-footer .primary')).tap()
  const taggedCount = (await page.$$('.peach-dish-row')).length
  assert.ok(taggedCount > 0, '标签与分类共同筛选')
  const search = await page.$('.peach-search-row input')
  await search.input('三文鱼')
  await page.waitFor(300)
  assert.equal((await page.$$('.peach-dish-row')).length, 1, '搜索与分类、标签共同筛选')
  assert.ok((await (await page.$('.peach-dish-row')).text()).includes('香煎三文鱼拼盘'))
  console.log('搜索结果已就绪，打开详情')
  await bounded((await page.$('.peach-dish-main')).tap(), '点击菜品详情', 8000)
  await waitFor(async () => (await mini.currentPage()).$('.detail-actions'), '菜品详情')
  await bounded(mini.native().navigateLeft(), '点击原生返回', 8000)
  await waitFor(
    async () => (await mini.currentPage()).path === 'pages/meal/index',
    '原生返回选菜页',
    8000
  )
  page = await mini.currentPage()
  assert.equal(await (await page.$('.peach-search-row input')).value(), '三文鱼')
  await (await page.$('.peach-filter-button')).tap()
  assert.equal(
    (await page.$$('.catalog-filter-sheet .filter.selected')).length,
    3,
    '详情返回保留分类和标签'
  )
  await (await page.$('.catalog-filter-footer .primary')).tap()
  await (await page.$('.peach-search-row .icon-button')).tap()
  await page.waitFor(300)
  assert.equal((await page.$$('.peach-dish-row')).length, taggedCount, '清除搜索保留分类与标签')
  await (await page.$('.applied-catalog-filters .link-button')).tap()
  await page.waitFor(300)
  assert.ok((await page.$$('.peach-dish-row')).length > taggedCount, '清空筛选恢复列表')
  console.log('筛选已清除，检查共享清单')
  await (await page.$('.meal-basket-fab')).tap()
  await page.waitFor('.basket-item')
  assert.equal((await page.$$('.basket-item')).length, 2)
  const sharedText = await (await page.$('.basket-list')).text()
  assert.ok(sharedText.includes('阿远') && sharedText.includes('小禾'))
  await mini.screenshot({ path: path.join(output, '03-basket.png') })
  await (await page.$('.basket-footer .danger-link')).tap()
  await waitFor(
    async () => (await app.store.get(s.id)).meals[0].selections[actor].length === 0,
    '清空本人的选择'
  )
  assert.deepEqual((await app.store.get(s.id)).meals[0].selections[other], [s.dishes[0].id])
  await waitFor(async () => (await page.$$('.basket-item')).length === 1, '保留家人选择')
  await (await page.$('.basket-header .icon-button')).tap()
  assert.equal(await (await page.$('.basket-badge')).text(), '1')
  const reselect = await page.$$('.peach-dish-row .choose-button')
  await reselect[0].tap()
  await page.waitFor(300)
  await reselect[1].tap()
  await page.waitFor(300)
  await app.store.update(s.id, (current) =>
    execute(
      current,
      actor,
      'dish.delete',
      { id: s.dishes[0].id, revision: current.dishes[0].revision },
      env
    )
  )
  await waitFor(
    async () => (await (await page.$('.basket-badge')).text()) === '1',
    '删除菜品后清理当前选择',
    20000
  )
  const afterDelete = await app.store.get(s.id)
  assert.ok(
    Object.values(afterDelete.meals[0].selections).every((ids) => !ids.includes(s.dishes[0].id))
  )
  await (await page.$('.meal-basket-fab')).tap()
  const basketButtons = await page.$$('.basket-footer .primary')
  await basketButtons[0].tap()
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
  console.log('检查采购页')
  page = await mini.navigateTo('/pages/shopping/index?mealId=ux-meal')
  await page.waitFor('.purchase-summary')
  assert.ok((await page.$$('.primary')).length > 0, '采购页主操作按钮')
  await mini.screenshot({ path: path.join(output, '06-shopping.png') })
  console.log('检查完成页')
  page = await mini.navigateTo('/pages/complete/index?mealId=ux-meal')
  await page.waitFor('.completion-heading')
  await mini.screenshot({ path: path.join(output, '07-complete.png') })
  await mini.switchTab('/pages/inventory/index')
  await mini.screenshot({ path: path.join(output, '08-stock-empty.png') })
  page = await mini.navigateTo('/pages/capture/index?kind=stock')
  await page.waitFor('.capture-description')
  await mini.screenshot({ path: path.join(output, '09-capture.png') })
  await (await page.$('.capture-description')).input('番茄和鸡蛋')
  await (await page.$('.primary')).tap()
  await page.waitFor('.capture-result')
  const qty = await page.$('.capture-result .quantity-input')
  assert.equal(await qty.value(), '')
  await qty.input('500')
  await mini.screenshot({ path: path.join(output, '10-stock-confirm.png') })
  await (await page.$('.capture-result .stock-editor .primary')).tap()
  await waitFor(async () => (await app.store.get(s.id)).batches.length === 2, '批量入库')
  await app.store.update(s.id, (current) => ({
    space: { ...current, dishes: [], meals: [], wishes: {}, batches: [] },
  }))
  await mini.reLaunch('/pages/index/index')
  await waitFor(async () => (await mini.currentPage())?.$('.home-intro'), '空菜谱首页')
  await mini.navigateTo('/pages/recommend/index?newMeal=yes')
  await waitFor(
    async () => (await mini.currentPage()).$('.assistant-dish'),
    '无菜谱 AI 搭配',
    35000
  )
  page = await mini.currentPage()
  await mini.screenshot({ path: path.join(output, '11-ai-cold-start.png') })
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
      '筛选面板中的分类列表',
      '连续选择不跳页',
      '菜数角标',
      '同菜多人去重',
      '清空本人保留他人',
      '删除菜品后清理当前选择',
      '分类、标签和搜索组合筛选',
      '详情返回保留筛选并清除搜索',
      '展开清单',
      '确认菜单',
      '做饭步骤',
      '采购页渲染与主按钮',
      '完成页渲染',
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
          const close = spawnCli(['close', '--project', projectPath], {
            windowsHide: true,
            stdio: 'ignore',
          })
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
