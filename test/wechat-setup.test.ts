import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

function fixture(t: { after: (fn: () => void) => void }) {
  const root = mkdtempSync(join(tmpdir(), 'meiwei-wechat-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'scripts'))
  mkdirSync(join(root, 'config'))
  for (const file of [
    'project.config.example.json',
    'scripts/prepare-wechat.cjs',
    'scripts/configure-wechat.cjs',
  ]) {
    copyFileSync(fileURLToPath(new URL('../' + file, import.meta.url)), join(root, file))
  }
  const run = (script: string, env: Record<string, string> = {}) =>
    spawnSync(process.execPath, [join(root, 'scripts', script + '.cjs')], {
      encoding: 'utf8',
      env: { ...process.env, WECHAT_APP_ID: '', TARO_APP_API_BASE: '', ...env },
    })
  return { root, run }
}

test('WeChat preparation creates a missing config but preserves existing local settings byte for byte', (t) => {
  const { root, run } = fixture(t)
  assert.equal(run('prepare-wechat').status, 0)
  const file = join(root, 'project.config.json')
  const config = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(config.miniprogramRoot, 'dist/weapp/')

  assert.equal(config.appid, 'touristappid')
  config.setting.es6 = false
  config.setting.babelSetting = { ignore: ['local-plugin'] }
  const original = JSON.stringify(config, null, 4) + '\n'
  writeFileSync(file, original)
  assert.equal(run('prepare-wechat').status, 0)
  assert.equal(readFileSync(file, 'utf8'), original)
})

test('WeChat configuration changes only local files and never logs the supplied AppID', (t) => {
  const { root, run } = fixture(t)
  const template = readFileSync(join(root, 'project.config.example.json'), 'utf8')
  writeFileSync(join(root, 'config/environment.local.json'), JSON.stringify({ retained: true }))
  const appId = 'wx' + '0'.repeat(16)
  const result = run('configure-wechat', {
    WECHAT_APP_ID: appId,
  })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(JSON.parse(readFileSync(join(root, 'project.config.json'), 'utf8')).appid, appId)
  assert.equal(readFileSync(join(root, 'project.config.example.json'), 'utf8'), template)
  assert.equal((result.stdout + result.stderr).includes(appId), false)
  assert.equal(
    readFileSync(join(root, 'config/environment.local.json'), 'utf8'),
    JSON.stringify({ retained: true })
  )
  const original = readFileSync(join(root, 'project.config.json'), 'utf8')
  assert.notEqual(run('configure-wechat', { WECHAT_APP_ID: 'invalid' }).status, 0)
  assert.notEqual(run('configure-wechat').status, 0)
  assert.equal(readFileSync(join(root, 'project.config.json'), 'utf8'), original)
})

test('API base configuration stays in the ignored local file and never changes tracked templates', (t) => {
  const { root, run } = fixture(t)
  const template = readFileSync(join(root, 'project.config.example.json'), 'utf8')
  writeFileSync(
    join(root, 'config/environment.local.json'),
    JSON.stringify({ retained: true, apiBase: 'https://old.example.com' })
  )
  const result = run('configure-wechat', {
    TARO_APP_API_BASE: 'https://api.example.com/',
  })
  assert.equal(result.status, 0, result.stderr)
  const project = JSON.parse(readFileSync(join(root, 'project.config.json'), 'utf8'))
  assert.equal(project.appid, 'touristappid')

  assert.deepEqual(JSON.parse(readFileSync(join(root, 'config/environment.local.json'), 'utf8')), {
    retained: true,
    apiBase: 'https://api.example.com',
  })
  assert.equal(readFileSync(join(root, 'project.config.example.json'), 'utf8'), template)
  assert.notEqual(run('configure-wechat', { TARO_APP_API_BASE: 'ftp://bad' }).status, 0)
})
