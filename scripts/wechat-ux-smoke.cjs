/** 使用独立项目与本地假数据验收微信界面，绝不连接正式餐桌。 */
const fs = require('node:fs/promises')
const { existsSync } = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const assert = require('node:assert/strict')
const net = require('node:net')
const { spawn } = require('node:child_process')
const { createRequire } = require('node:module')
const automator = require(process.env.AUTOMATOR_MODULE || 'miniprogram-automator')
const { createServer } = require('../server/index.js')
const { createSpace, execute } = require('../server/lib/index.js')
const { sampleDishes } = require('../server/lib/fixtures.js')
const { actorIdFromOpenId } = require('../server/auth.js')
const root = path.resolve(__dirname, '..')
const requireServer = createRequire(path.join(root, 'server/package.json'))
const { ScriptedModel, assistantMessage, functionCall } = requireServer('@openai/agents/testing')
const fixtureRoot = process.env.UX_FIXTURE_DIR || path.join(os.tmpdir(), 'meiwei-ux-' + Date.now())
const output = process.env.UX_OUTPUT_DIR || path.join(os.tmpdir(), 'meiwei-ux-evidence')
const cliCandidates = [
  'C:/Program Files (x86)/Tencent/微信web开发者工具/cli.bat',
  'D:/Program Files (x86)/Tencent/微信web开发者工具/cli.bat',
]
const cli = process.env.WECHAT_CLI || cliCandidates.find(existsSync) || cliCandidates[0]
let mini, server, agent, cliProcess, projectPath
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
      AGENT_ENABLED: '1',
    },
    agentModels: {
      concierge: new ScriptedModel([
        [functionCall('get_inventory', {}, { callId: 'ux-call-1' })],
        [assistantMessage('这顿饭可以一起选。')],
      ]),
      planner: new ScriptedModel([]),
      photo: new ScriptedModel([]),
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
          : context.kind === 'recipe.simple'
            ? {
                recipe: {
                  name: '清炒菠菜',
                  category: '素菜',
                  description: '菠菜清炒，口感鲜嫩。',
                  steps: ['洗净菠菜。', '锅热后放入菠菜。', '炒熟调味后出锅。'],
                },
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
  agent = app.agent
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
  const localProject = JSON.parse(await fs.readFile(path.join(root, 'project.config.json'), 'utf8'))
  const fixtureAppId =
    process.env.UX_APPID_FROM_PROJECT === '1' ? localProject.appid : 'touristappid'
  if (process.env.UX_APPID_FROM_PROJECT === '1' && !/^wx[0-9a-f]{16}$/i.test(fixtureAppId || ''))
    throw new Error('本地项目没有可用于开发者工具预览的 AppID')
  await fs.writeFile(
    path.join(project, 'project.config.json'),
    JSON.stringify({
      appid: fixtureAppId,
      projectname: 'meiwei-ux-fixture',
      compileType: 'miniprogram',
      miniprogramRoot: 'miniprogram/',
      setting: { urlCheck: false, es6: false, minified: false, enhance: false },
      libVersion: localProject.libVersion || '3.8.0',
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
    const line = String(data).replaceAll(fixtureAppId, '[预览 AppID]')
    log.push(line)
    process.stdout.write(line)
  })
  cliProcess.stderr.on('data', (data) => {
    const line = String(data).replaceAll(fixtureAppId, '[预览 AppID]')
    log.push(line)
    process.stderr.write(line)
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
  console.log('正在检查小桃对话')
  await waitFor(async () => (await mini.currentPage())?.$('.composer'), '小桃首页')
  let page = await mini.currentPage()
  await (await page.$('.composer-input')).input('今天一起吃饭')
  await (await page.$('.composer-send')).tap()
  await waitFor(
    async () => {
      const list = await page.$('.chat-message-list')
      return list && (await list.text()).includes('这顿饭可以一起选')
    },
    '对话回复',
    20000
  )
  await page.waitFor('.tool-calls')
  assert.ok((await (await page.$('.tool-calls-title')).text()).includes('工具调用'))
  await mini.screenshot({ path: path.join(output, '01-home.png') })

  console.log('检查共同点菜、单人撤回和确认')
  await (await page.$('.chat-context-btn')).tap()
  await waitFor(async () => (await mini.currentPage()).path === 'pages/meal/index', '进入本餐')
  page = await mini.currentPage()
  await page.waitFor('.dish-row')
  const pick = async (index) => (await page.$$('.dish-row .dish-pick'))[index].tap()
  await pick(0)
  await waitFor(
    async () => (await app.store.get(s.id)).meals[0].selections[actor]?.includes(s.dishes[0].id),
    '两人点同一道菜'
  )
  assert.equal(await (await page.$('.basket-count')).text(), '1')
  await pick(1)
  await waitFor(async () => (await (await page.$('.basket-count')).text()) === '2', '菜单菜数')
  await (await page.$('.basket-bar')).tap()
  await page.waitFor('.basket-list')
  const shared = await (await page.$('.basket-list')).text()
  assert.ok(shared.includes('阿远') && shared.includes('我'))
  await mini.screenshot({ path: path.join(output, '02-shared-menu.png') })
  await (await page.$('.sheet-head .icon-btn')).tap()
  await pick(0)
  await waitFor(
    async () => (await app.store.get(s.id)).meals[0].selections[actor]?.length === 1,
    '撤回本人选择'
  )
  assert.deepEqual((await app.store.get(s.id)).meals[0].selections[other], [s.dishes[0].id])
  await (await page.$('.basket-bar')).tap()
  await (await page.$('.sheet-footer .btn-primary')).tap()
  await waitFor(
    async () => (await app.store.get(s.id)).meals[0].status === 'cooking',
    '确认一次定下菜单'
  )
  await page.waitFor('.menu-list')
  await mini.screenshot({ path: path.join(output, '03-confirmed.png') })

  console.log('检查食材的有、用完和恢复')
  await mini.switchTab('/pages/inventory/index')
  page = await mini.currentPage()
  await page.waitFor('.pantry-form')
  await (await page.$('.pantry-form input')).input('西红柿')
  await (await page.$('.pantry-form .btn-primary')).tap()
  const pantryIs = async (present) =>
    (await app.store.get(s.id)).pantry.find((item) => item.name === '番茄')?.present === present
  await waitFor(() => pantryIs(true), '添加食材')
  await page.waitFor('.list-item')
  await (await page.$('.list-item .btn-ghost')).tap()
  await waitFor(() => pantryIs(false), '标记用完')
  await page.waitFor('.pantry-used-toggle')
  await (await page.$('.pantry-used-toggle')).tap()
  await page.waitFor('.list-item .btn-ghost')
  await (await page.$('.list-item .btn-ghost')).tap()
  await waitFor(() => pantryIs(true), '恢复食材')
  await mini.screenshot({ path: path.join(output, '04-pantry.png') })

  console.log('检查从菜名生成和修改菜谱')
  await mini.switchTab('/pages/menu/index')
  page = await mini.currentPage()
  await mini.screenshot({ path: path.join(output, '06-menu.png') })
  await (await page.$('.catalog-add')).tap()
  await waitFor(async () => (await mini.currentPage()).path === 'pages/edit/index', '添加菜谱')
  page = await mini.currentPage()
  console.log('  填写菜名')
  await page.waitFor('.text-input-control')
  await (await page.$('input.text-input-control')).input('清炒菠菜')
  console.log('  生成草稿')
  await page.waitFor('.recipe-assist')
  await (await page.$('.recipe-assist')).tap()
  await waitFor(
    async () => {
      const draft = await page.$('.recipe-preview')
      return draft && (await draft.text()).includes('菠菜清炒')
    },
    '菜谱草稿',
    22000
  )
  console.log('  使用草稿并保存')
  await (await page.$('.recipe-preview .btn-primary')).tap()
  await (await page.$('textarea.textarea-input')).input('家里的清炒做法。')
  const save = (await page.$$('.btn-primary')).at(-1)
  await save.tap()
  await waitFor(
    async () =>
      (await app.store.get(s.id)).dishes.some(
        (dish) =>
          dish.name === '清炒菠菜' &&
          dish.description === '家里的清炒做法。' &&
          dish.steps.length === 3
      ),
    '保存人工修改后的菜谱'
  )

  page = await mini.navigateTo('/pages/complete/index?mealId=ux-meal')
  await page.waitFor('.complete-header')
  await (await page.$('.sticky-bar .btn-primary')).tap()
  await waitFor(async () => (await app.store.get(s.id)).meals[0].status === 'completed', '记录用餐')
  assert.equal(await pantryIs(true), true)
  await mini.screenshot({ path: path.join(output, '05-complete.png') })
  console.log('检查其余页面布局')

  console.log('检查工具调用历史与新对话')
  page = await mini.reLaunch('/pages/index/index')
  await page.waitFor('.chat-new')
  await page.waitFor('.tool-calls')
  await mini.screenshot({ path: path.join(output, '07-home-history.png') })
  await (await page.$('.chat-new')).tap()
  await waitFor(async () => !(await page.$('.message')), '新对话清空消息')
  await mini.screenshot({ path: path.join(output, '10-new-chat.png') })

  const report = {
    ok: true,
    project,
    output,
    assertions: [
      '首页对话',
      '多人共用菜单和单人撤回',
      '一次确认',
      '食材标记与恢复',
      '生成并修改菜谱',
      '记录用餐',
      '工具调用展示',
      '新对话清空',
    ],
  }
  await fs.writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report))
}
bounded(main(), '微信交互验收', 420000)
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
    agent?.close()
    if (cliProcess) cliProcess.kill()
  })
