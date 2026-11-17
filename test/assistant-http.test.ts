import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createSpace } from '../src/domain/index.ts'
import type { AssistantTask } from '../src/domain/assistant.ts'

test('HTTP assistant image routes accept an uploaded image and return its structured draft', async () => {
  const require = createRequire(import.meta.url)
  const { createServer } = require('../server/index.js')
  const { signSession } = require('../server/auth.js')
  const dir = await mkdtemp(path.join(tmpdir(), 'meiwei-assistant-http-'))
  const secret = 's'.repeat(32)
  const actor = 'a'.repeat(32)
  const requests: { url: string; body: string; headers: Record<string, string> }[] = []
  const app = createServer({
    env: {
      WECHAT_APP_ID: 'wx' + '0'.repeat(16),
      WECHAT_APP_SECRET: 'test-only',
      SESSION_SECRET: secret,
      DATA_DIR: dir,
      STORAGE_DIR: path.join(dir, 'images'),
      AI_BASE_URL: 'https://model.example/v1',
      AI_MODEL: 'image-model',
      AI_API_KEY: 'test-only',
    },
    fetcher: async (url: string, request: { body: string; headers: Record<string, string> }) => {
      requests.push({ url, ...request })
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  summary: '图片已整理',
                  recipe: {
                    name: '番茄炒蛋',
                    category: '家常',
                    servings: 2,
                    minutes: 15,
                    ingredients: [{ name: '番茄', qty: 500, unit: 'g' }],
                    steps: ['炒熟'],
                  },
                  checks: [],
                }),
              },
            },
          ],
        }),
      }
    },
  })
  try {
    await app.store.create(createSpace('home', '家', actor, '我'))
    const photo = await app.storage.save(
      'home',
      actor,
      Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
      'jpg'
    )
    await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve))
    const base = 'http://127.0.0.1:' + app.server.address().port
    const health = (await (await fetch(base + '/health')).json()) as {
      apiVersion: number
      features: string[]
    }
    assert.equal(health.apiVersion, 2)
    assert.ok(health.features.includes('assistant.images'))
    const { verifyApi } = require('../scripts/verify-api.cjs')
    await verifyApi(base)
    await assert.rejects(
      verifyApi(base, async () => ({ ok: true, json: async () => ({ ok: true }) })),
      /先部署当前 API/
    )
    const headers = {
      Authorization: 'Bearer ' + signSession(actor, secret),
      'Content-Type': 'application/json',
    }
    const start = await fetch(base + '/api/assistant/start', {
      method: 'POST',
      headers,
      body: JSON.stringify({ spaceId: 'home', data: { kind: 'recipe.draft', photo } }),
    })
    const result = (await start.json()) as { task: AssistantTask }
    assert.equal(start.status, 200)
    assert.equal(result.task.kind, 'recipe.draft')
    await app.assistant.waitForIdle()
    const get = await fetch(base + '/api/assistant/get', {
      method: 'POST',
      headers,
      body: JSON.stringify({ spaceId: 'home', data: { taskId: result.task.id } }),
    })
    const finished = (await get.json()) as { task: AssistantTask }
    assert.equal(finished.task.status, 'done')
    assert.equal(finished.task.output?.recipe?.name, '番茄炒蛋')
    assert.equal(finished.task.output?.recipe?.verified, false)
    assert.equal(requests.length, 1)
    assert.equal(requests[0].url, 'https://model.example/v1/chat/completions')
    assert.equal(requests[0].headers.Authorization, 'Bearer test-only')
    assert.equal(
      JSON.parse(requests[0].body).messages[1].content[1].image_url.url,
      'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString('base64')
    )
    assert.ok(!JSON.stringify(finished.task).includes('test-only'))
    const again = await fetch(base + '/api/assistant/start', {
      method: 'POST',
      headers,
      body: JSON.stringify({ spaceId: 'home', data: { kind: 'recipe.draft', photo } }),
    })
    const cached = (await again.json()) as { task: AssistantTask }
    assert.equal(cached.task.id, result.task.id)
    assert.equal(cached.task.status, 'done')
    assert.equal(requests.length, 1)
    for (const invalid of [
      'spaces/other/' + actor + '/x.jpg',
      'spaces/home/other/x.jpg',
      'spaces/home/' + actor + '/../x.jpg',
    ]) {
      const denied = await fetch(base + '/api/assistant/start', {
        method: 'POST',
        headers,
        body: JSON.stringify({ spaceId: 'home', data: { kind: 'recipe.draft', photo: invalid } }),
      })
      assert.equal(denied.status, 403)
    }
    const denied = await fetch(base + '/api/assistant/get', {
      method: 'POST',
      headers: { ...headers, Authorization: 'Bearer ' + signSession('b'.repeat(32), secret) },
      body: JSON.stringify({ spaceId: 'home', data: { taskId: result.task.id } }),
    })
    assert.equal(denied.status, 403)
    assert.equal(requests.length, 1)
  } finally {
    await new Promise<void>((resolve) => app.server.close(() => resolve()))
    await rm(dir, { recursive: true, force: true })
  }
})

test('image assistant rejects invalid bytes and missing model configuration before sending to the provider', async () => {
  const require = createRequire(import.meta.url)
  const { makeAssistantModel } = require('../server/assistant-model.js')
  let calls = 0
  const fetcher = async () => {
    calls++
    throw new Error('unexpected upstream request')
  }
  const storage = { read: async () => Buffer.from('invalid image') }
  const unavailable = makeAssistantModel(storage, {}, fetcher)
  await assert.rejects(
    unavailable({ kind: 'recipe.draft' }, { photo: 'photo' }),
    (error: Error & { code: string }) => error.code === 'AI_NOT_CONFIGURED'
  )
  const model = makeAssistantModel(
    storage,
    {
      AI_BASE_URL: 'https://model.example/v1',
      AI_MODEL: 'image-model',
      AI_API_KEY: 'test-only',
    },
    fetcher
  )
  await assert.rejects(model({ kind: 'recipe.draft' }, { photo: 'photo' }), /JPEG、PNG 和 WebP/)
  assert.equal(calls, 0)
})

test('model failures expose a safe category without the upstream error body', async () => {
  const require = createRequire(import.meta.url)
  const { makeAssistantModel } = require('../server/assistant-model.js')
  const env = {
    AI_BASE_URL: 'https://model.example/v1',
    AI_MODEL: 'test-model',
    AI_API_KEY: 'test-only',
  }
  const timeout = makeAssistantModel({}, env, async () => {
    throw Object.assign(new Error('private provider details'), { name: 'TimeoutError' })
  })
  await assert.rejects(
    timeout({ kind: 'stock.parse' }, { kind: 'stock.parse' }),
    (error: Error & { code: string }) =>
      error.code === 'AI_TIMEOUT' && !error.message.includes('private provider details')
  )
  const rejected = makeAssistantModel({}, env, async () => ({ ok: false, status: 503 }))
  await assert.rejects(
    rejected({ kind: 'stock.parse' }, { kind: 'stock.parse' }),
    (error: Error & { code: string; upstreamStatus: number }) =>
      error.code === 'AI_UPSTREAM' && error.upstreamStatus === 503
  )
})

test('model requests use the configured timeout and retry a transient upstream failure once', async () => {
  const require = createRequire(import.meta.url)
  const { makeAssistantModel } = require('../server/assistant-model.js')
  const env = {
    AI_BASE_URL: 'https://model.example/v1',
    AI_MODEL: 'test-model',
    AI_API_KEY: 'test-only',
  }
  const timeoutOf = (value: string) =>
    makeAssistantModel({}, { ...env, AI_TIMEOUT_MS: value }, async () => ({ ok: true })).timeoutMs
  assert.equal(timeoutOf('90000'), 90000)
  assert.equal(timeoutOf('180000'), 180000)
  assert.equal(timeoutOf('1000'), 90000)
  assert.equal(timeoutOf('999999'), 300000)
  let calls = 0
  const content = {
    summary: '整理好了',
    checks: [],
    items: [{ name: '番茄', qty: 1, unit: 'g' }],
  }
  const model = makeAssistantModel({}, env, async () => {
    calls++
    if (calls === 1) return { ok: false, status: 503 }
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content: JSON.stringify(content) } }] }),
    }
  })
  const result = await model({ kind: 'stock.parse' }, { kind: 'stock.parse' })
  assert.equal(calls, 2)
  assert.equal(result.items[0].name, '番茄')
  let timeouts = 0
  const slow = makeAssistantModel({}, env, async () => {
    timeouts++
    throw Object.assign(new Error('slow provider'), { name: 'TimeoutError' })
  })
  await assert.rejects(
    slow({ kind: 'stock.parse' }, { kind: 'stock.parse' }),
    (error: Error & { code: string }) => error.code === 'AI_TIMEOUT'
  )
  assert.equal(timeouts, 1)
})
