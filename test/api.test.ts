import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtempSync, rmSync } from 'node:fs'
import { utimes } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSpace, copy } from '../src/domain/index.ts'
const require = createRequire(import.meta.url)
const serverRequire = createRequire(new URL('../server/package.json', import.meta.url))
const hasOss = (() => {
  try {
    serverRequire.resolve('ali-oss')
    return true
  } catch {
    return false
  }
})()
const { createHandler } = require('../server/handler.js')
const { parseVision, makeVision } = require('../server/vision.js')
const { exchangeCode, signSession, verifySession } = require('../server/auth.js')
const { FileStore } = require('../server/store.js')
const { createStorage } = require('../server/storage.js')
const { cleanup, referencedPhotoIds } = require('../server/cleanup.js')
const { createServer } = require('../server/index.js')

type Space = ReturnType<typeof createSpace>
function memoryStore(initial: Space[] = []) {
  const records = new Map(initial.map((s) => [s.id, s]))
  return {
    records,
    list: async (actorId: string) =>
      [...records.values()].filter((s) => s.members.some((m) => m.id === actorId)),
    get: async (id: string) => copy(records.get(id)!),
    create: async (space: Space) => {
      if (records.has(space.id)) throw new Error('duplicate')
      records.set(space.id, space)
    },
    update: async (id: string, change: (space: Space) => { space: Space; result: unknown }) => {
      const out = change(copy(records.get(id)!))
      records.set(id, out.space)
      return out
    },
  }
}
const env = () => ({ now: 1792483200000, id: () => 'new', random: () => 0.1 })

test('recognition caches bind the input and expose status only to the requesting member', async () => {
  const store = memoryStore([createSpace('space', '家', 'owner', '我')])
  let calls = 0
  const handle = createHandler(
    store,
    async (kind: string, photo: string) => {
      calls++
      return { kind, photo, source: 'ai', dish: { verified: false } }
    },
    env
  )
  const event = {
    action: 'recognize',
    spaceId: 'space',
    data: { kind: '成品照片', photo: 'spaces/space/owner/image.jpg', requestId: 'input' },
  }
  await handle(event, 'owner')
  const status = await handle(
    { action: 'recognize.status', spaceId: 'space', data: { requestId: 'input' } },
    'owner'
  )
  assert.equal(status.jobStatus, 'done')
  assert.equal(status.draft.kind, '成品照片')
  await assert.rejects(
    () => handle({ ...event, data: { ...event.data, kind: '食材照片' } }, 'owner'),
    /识别内容已变化/
  )
  await assert.rejects(
    () =>
      handle(
        { action: 'recognize.status', spaceId: 'space', data: { requestId: 'input' } },
        'outsider'
      ),
    /尚未加入/
  )
  assert.equal(calls, 1)
})

test('server handler ignores forged user IDs and enforces membership on reads and writes', async () => {
  const owner = createSpace('space', '家', 'owner', '我'),
    store = memoryStore([owner]),
    handle = createHandler(
      store,
      async () => {
        throw new Error('not configured')
      },
      env
    )
  await assert.rejects(
    () => handle({ action: 'space.get', spaceId: 'space', data: { actorId: 'owner' } }, 'outsider'),
    /尚未加入/
  )
  await assert.rejects(
    () =>
      handle(
        {
          action: 'execute',
          spaceId: 'space',
          command: 'space.rename',
          data: { name: '恶意', actorId: 'owner' },
        },
        'outsider'
      ),
    /尚未加入/
  )
  assert.equal(store.records.get('space')!.name, '家')
  const response = await handle(
    { action: 'execute', spaceId: 'space', command: 'space.rename', data: { name: '新家' } },
    'owner'
  )
  assert.equal(response.space.name, '新家')
  assert.deepEqual(response.space.receipts, {})
  assert.deepEqual(response.space.limits, {
    assistant: { used: 0, limit: 20 },
    recognize: { used: 0, limit: 20 },
    review: { used: 0, limit: 0 },
  })
})

test('invited members can join through the server handler and read the joined space', async () => {
  const owner = createSpace('space', '家', 'owner', '我'),
    store = memoryStore([owner]),
    handle = createHandler(store, async () => null, env)
  const token = (
    await handle(
      { action: 'execute', spaceId: 'space', command: 'space.invite', data: {} },
      'owner'
    )
  ).result
  const joined = await handle(
    {
      action: 'execute',
      spaceId: 'space',
      command: 'space.join',
      data: { token, name: '家人' },
    },
    'joiner'
  )
  assert.ok(joined.space.members.some((m: { id: string }) => m.id === 'joiner'))
  const boot = await handle({ action: 'bootstrap', spaceId: 'space' }, 'joiner')
  assert.equal(boot.space.id, 'space')
  assert.ok(boot.spaces.some((s: { id: string }) => s.id === 'space'))
})

test('invitation preview validates the token before asking for a nickname', async () => {
  const owner = createSpace('space', '家', 'owner', '我'),
    store = memoryStore([owner]),
    handle = createHandler(store, async () => null, env)
  const token = (
    await handle(
      { action: 'execute', spaceId: 'space', command: 'space.invite', data: {} },
      'owner'
    )
  ).result
  const preview = await handle(
    { action: 'space.inviteInfo', spaceId: 'space', data: { token } },
    'outsider'
  )
  assert.equal(preview.invite.spaceName, '家')
  await assert.rejects(
    () =>
      handle(
        { action: 'space.inviteInfo', spaceId: 'space', data: { token: 'wrong' } },
        'outsider'
      ),
    /邀请无效/
  )
})
test('vision output is treated as a draft and cannot inject URLs or mark itself verified', () => {
  const draft = parseVision(
    JSON.stringify({
      name: '一道菜',
      photo: 'https://evil.example/x',
      verified: true,
      ingredients: [{ name: '菠菜', qty: null, unit: 'g' }],
      steps: ['核对后制作'],
    }),
    '成品照片',
    'spaces/s/u/photo.jpg'
  )
  assert.equal(draft.dish.verified, false)
  assert.equal(draft.dish.photo, 'spaces/s/u/photo.jpg')
  assert.equal(draft.dish.ingredients[0].qty, 0)
  assert.throws(() => parseVision('这不是 JSON', '成品照片', 'x'), /有效 JSON/)
  const ingredient = parseVision(
    JSON.stringify({ name: '菠菜', qty: 200, unit: 'G', category: '蔬菜' }),
    '食材照片',
    'spaces/s/u/photo.jpg'
  )
  assert.deepEqual(ingredient.dish.ingredients, [{ name: '菠菜', qty: 200, unit: 'g' }])
  assert.equal(ingredient.source, 'ai')
  const nested = parseVision(
    JSON.stringify({ name: '菠菜', ingredients: [{ name: '菠菜', qty: 200, unit: 'g' }] }),
    '食材照片',
    'spaces/s/u/photo.jpg'
  )
  assert.deepEqual(nested.dish.ingredients, [{ name: '菠菜', qty: 200, unit: 'g' }])
})

test('AI jobs reuse successful request IDs and enforce the daily quota before calling a model', async () => {
  const space = createSpace('space', '家', 'owner', '我'),
    store = memoryStore([space])
  let calls = 0
  const handle = createHandler(
    store,
    async () => {
      calls++
      return { source: 'ai', dish: { verified: false } }
    },
    env
  )
  const event = (id: string) => ({
    action: 'recognize',
    spaceId: 'space',
    data: { kind: '成品照片', photo: 'spaces/space/owner/photo.jpg', requestId: id },
  })
  await handle(event('first'), 'owner')
  await handle(event('first'), 'owner')
  assert.equal(calls, 1)
  for (let i = 1; i < 20; i++) await handle(event('job' + i), 'owner')
  await assert.rejects(() => handle(event('over-quota'), 'owner'), /次数用完/)
  assert.equal(calls, 20)
  await assert.rejects(
    () =>
      handle(
        {
          ...event('forged'),
          data: { ...event('forged').data, photo: 'spaces/other/owner/file.jpg' },
        },
        'owner'
      ),
    /自己的餐桌/
  )
  await assert.rejects(
    () =>
      handle(
        {
          ...event('traversal'),
          data: { ...event('traversal').data, photo: 'spaces/space/owner/../../other/file.jpg' },
        },
        'owner'
      ),
    /自己的餐桌/
  )
})

test('concurrent first login reuses a deterministic home without overwriting it', async () => {
  const store = memoryStore()
  const handle = createHandler(store, async () => null, env)
  const result = await Promise.all([
    handle({ action: 'bootstrap' }, 'owner'),
    handle({ action: 'bootstrap' }, 'owner'),
  ])
  assert.equal(store.records.size, 1)
  assert.equal(result[0].space.id, result[1].space.id)
  assert.equal(store.records.get(result[0].space.id)!.ownerId, 'owner')
})

test('vision transport uses configured HTTPS endpoint, image bytes and a private authorization header', async () => {
  let captured: { url?: string; options?: { headers: Record<string, string>; body: string } } = {}
  const image = Buffer.from([255, 216, 255, 224])
  const model = makeVision(
    { read: async () => image },
    {
      AI_API_KEY: 'unit-test-only',
      AI_MODEL: 'test-vision',
      AI_BASE_URL: 'https://model.example.test/v1',
    },
    async (url: string, options: { headers: Record<string, string>; body: string }) => {
      captured = { url, options }
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  name: '待确认菜品',
                  ingredients: [{ name: '菠菜', qty: 0, unit: 'g' }],
                }),
              },
            },
          ],
        }),
      }
    }
  )
  const draft = await model('成品照片', 'spaces/s/u/a.jpg')
  assert.equal(captured.url, 'https://model.example.test/v1/chat/completions')
  assert.equal(captured.options!.headers.Authorization, 'Bearer unit-test-only')
  assert.equal(
    JSON.parse(captured.options!.body).messages[1].content[1].image_url.url,
    'data:image/jpeg;base64,' + image.toString('base64')
  )
  assert.equal(draft.dish.verified, false)
  assert.ok(!JSON.stringify(draft).includes('unit-test-only'))
})

test('vision is optional: missing configuration returns a clear code without leaking secrets', async () => {
  const model = makeVision({ read: async () => Buffer.from([]) }, {}, async () => {
    throw new Error('must not call')
  })
  await assert.rejects(
    () => model('成品照片', 'spaces/s/u/a.jpg'),
    (error: Error & { code: string }) => {
      assert.equal(error.code, 'AI_NOT_CONFIGURED')
      assert.match(error.message, /图片识别暂不可用/)
      return true
    }
  )
})

test('session tokens are signed, expire and reject tampering', () => {
  const secret = 'a'.repeat(32),
    actorId = 'a'.repeat(32),
    token = signSession(actorId, secret, 1000, 5000)
  assert.equal(verifySession(token, secret, 2000), actorId)
  assert.equal(verifySession(token, secret, 7000), null)
  assert.equal(
    verifySession(
      token.replace(/.$/, (c: string) => (c === 'a' ? 'b' : 'a')),
      secret
    ),
    null
  )
  assert.throws(() => signSession('not-an-actor', secret), /用户标识/)
})

test('file store persists spaces and serializes concurrent updates', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'meiwei-store-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = new FileStore(dir),
    space = createSpace('space', '家', 'owner', '我')
  await store.create(space)
  await Promise.all([
    store.update('space', (state: Space) => {
      state.name = '第一次改名'
      return { space: state, result: null }
    }),
    store.update('space', (state: Space) => {
      state.name = '第二次改名'
      return { space: state, result: null }
    }),
  ])
  const saved = await store.get('space'),
    all = await store.list('owner')
  assert.equal(all.length, 1)
  assert.match(saved.name, /第[一二]次改名/)
})

test('WeChat login exchanges codes and exposes useful failure codes', async () => {
  const ok = await exchangeCode('code', 'wx' + '0'.repeat(16), 'secret', async () => ({
    ok: true,
    json: async () => ({ openid: 'openid-1' }),
  }))
  assert.equal(ok.actorId.length, 32)
  await assert.rejects(
    () =>
      exchangeCode('code', 'wx' + '0'.repeat(16), 'secret', async () => ({
        ok: true,
        json: async () => ({ errcode: 40029, errmsg: 'invalid code' }),
      })),
    (error: Error & { code: string }) => {
      assert.equal(error.code, 'LOGIN_FAILED')
      assert.match(error.message, /invalid code/)
      return true
    }
  )
  await assert.rejects(
    () =>
      exchangeCode('code', 'wx' + '0'.repeat(16), 'secret', async () => {
        throw new Error('network')
      }),
    (error: Error & { code: string }) => {
      assert.equal(error.code, 'LOGIN_UNAVAILABLE')
      return true
    }
  )
})

test('cleanup removes only old unreferenced images', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'meiwei-clean-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const storage = createStorage({ directory: join(dir, 'storage') }),
    store = new FileStore(join(dir, 'spaces')),
    kept = await storage.save('space', 'owner', Buffer.from('kept'), 'png'),
    orphan = await storage.save('space', 'owner', Buffer.from('orphan'), 'png')
  const space = createSpace('space', '家', 'owner', '我')
  space.dishes = [{ photo: kept } as never]
  await store.create(space)
  assert.deepEqual([...referencedPhotoIds([space])], [kept])
  const old = new Date(Date.now() - 30 * 86400000)
  await utimes(join(dir, 'storage', 'uploads', ...orphan.split('/')), old, old)
  const result = await cleanup({
    store,
    storage,
    retentionDays: 7,
    dryRun: false,
    log: () => {},
  })
  assert.equal(result.deleted, 1)
  assert.equal((await storage.read(kept)).toString(), 'kept')
  await assert.rejects(() => storage.read(orphan), /ENOENT/)
})

test(
  'OSS storage returns signed object URLs without exposing the secret',
  { skip: hasOss ? false : 'ali-oss 未安装（运行 npm run server:install）' },
  () => {
    const storage = createStorage({
      driver: 'oss',
      oss: {
        region: 'oss-cn-hangzhou',
        bucket: 'test-bucket',
        accessKeyId: 'unit-test-id',
        accessKeySecret: 'unit-test-secret',
        prefix: 'meiwei-yuni/',
      },
    })
    assert.equal(storage.driver, 'oss')
    const url = storage.url('spaces/space/owner/photo.jpg', 'https://api.example.com')
    assert.match(
      url,
      /^https:\/\/test-bucket\.oss-cn-hangzhou\.aliyuncs\.com\/meiwei-yuni\/spaces\/space\/owner\/photo\.jpg\?/
    )
    assert.ok(url.includes('Signature='))
    assert.ok(!url.includes('unit-test-secret'))
  }
)

test('server routes login, bootstrap and image upload over HTTP', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'meiwei-http-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { server } = createServer({
    env: {
      WECHAT_APP_ID: 'wx' + '0'.repeat(16),
      WECHAT_APP_SECRET: 'unit-test-secret',
      SESSION_SECRET: 's'.repeat(32),
      DATA_DIR: dir,
      STORAGE_DIR: join(dir, 'storage'),
    },
    fetcher: async () => ({ ok: true, json: async () => ({ openid: 'openid-1' }) }),
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('server did not bind')
  const base = 'http://127.0.0.1:' + address.port
  const login = await fetch(base + '/api/login', {
      method: 'POST',
      body: JSON.stringify({ code: 'code-1' }),
    }),
    auth = (await login.json()) as { token: string }
  assert.ok(auth.token)
  const boot = (await (
    await fetch(base + '/api/bootstrap', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + auth.token },
      body: '{}',
    })
  ).json()) as { space: { id: string } }
  assert.ok(boot.space.id)
  const created = (await (
    await fetch(base + '/api/space/create', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + auth.token },
      body: JSON.stringify({ name: '新家', nickname: '我' }),
    })
  ).json()) as { space: { id: string; name: string } }
  assert.equal(created.space.name, '新家')
  const renamed = (await (
    await fetch(base + '/api/execute', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + auth.token },
      body: JSON.stringify({
        spaceId: created.space.id,
        command: 'space.rename',
        data: { name: '新家二' },
      }),
    })
  ).json()) as { space: { name: string } }
  assert.equal(renamed.space.name, '新家二')
  const image = Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    upload = (await (
      await fetch(base + '/api/upload', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + auth.token },
        body: JSON.stringify({
          spaceId: created.space.id,
          data: image.toString('base64'),
          ext: 'jpg',
        }),
      })
    ).json()) as { fileId: string; url: string }
  assert.ok(upload.fileId.startsWith('spaces/' + created.space.id + '/'))
  const file = await fetch(upload.url)
  assert.equal(file.status, 200)
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), image)
})
