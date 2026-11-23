import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createSpace, day } from '../src/domain/index.ts'

const require = createRequire(import.meta.url)
const requireServer = createRequire(path.join(process.cwd(), 'server', 'package.json'))
const { createServer } = require('../server/index.js') as {
  createServer: (options: Record<string, unknown>) => {
    server: {
      listen: (port: number, host: string, cb: () => void) => void
      close: () => void
      address: () => { port: number }
    }
    store: {
      create: (space: unknown) => Promise<unknown>
      get: (id: string) => Promise<any>
    }
    agent: { close: () => void }
  }
}
const { signSession } = require('../server/auth.js') as {
  signSession: (actorId: string, secret: string) => string
}
const { ScriptedModel, assistantMessage, functionCall } = requireServer(
  '@openai/agents/testing'
) as {
  ScriptedModel: new (steps: unknown[]) => unknown
  assistantMessage: (text: string) => unknown
  functionCall: (name: string, args: unknown, options?: { callId?: string }) => unknown
}

const ACTOR = 'a'.repeat(32)
const SECRET = 's'.repeat(32)

async function setup() {
  const dir = await mkdtemp(path.join(tmpdir(), 'agent-http-'))
  const app = createServer({
    env: {
      WECHAT_APP_ID: 'wx' + '0'.repeat(16),
      WECHAT_APP_SECRET: 'test-only',
      SESSION_SECRET: SECRET,
      DATA_DIR: dir,
      STORAGE_DIR: path.join(dir, 'images'),
      AGENT_ENABLED: '1',
      AGENT_DAILY_RUNS: '60',
    },
    fetcher: async () => ({
      ok: true,
      json: async () => ({ openid: 'openid-1' }),
    }),
    agentModels: {
      concierge: new ScriptedModel([[assistantMessage('好，先看看家里有什么。')]]),
      planner: new ScriptedModel([]),
      photo: new ScriptedModel([]),
    },
  })
  await app.store.create(createSpace('home', '我们的小家', ACTOR, '我'))
  await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + app.server.address().port
  return { dir, app, base }
}

function headers() {
  return {
    Authorization: 'Bearer ' + signSession(ACTOR, SECRET),
    'Content-Type': 'application/json',
  }
}

test('agent HTTP starts a run and SSE streams it to completion', async () => {
  const { dir, app, base } = await setup()
  try {
    const start = await fetch(base + '/api/agent/runs/start', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        spaceId: 'home',
        data: { text: '今天吃什么', clientRequestId: 'r-http-1' },
      }),
    })
    const started = (await start.json()) as {
      run: { id: string; status: string }
      conversation: { id: string }
    }
    assert.equal(start.status, 200)
    assert.equal(started.run.status, 'running')

    const controller = new AbortController()
    const events = await fetch(
      base + '/api/agent/events?spaceId=home&runId=' + started.run.id + '&after=0',
      { headers: { Authorization: headers().Authorization }, signal: controller.signal }
    )
    assert.equal(events.status, 200)
    assert.match(String(events.headers.get('content-type')), /text\/event-stream/)

    const reader = events.body!.getReader()
    const decoder = new TextDecoder()
    let text = ''
    const deadline = Date.now() + 5000
    while (!text.includes('event: completed')) {
      if (Date.now() > deadline) throw new Error('SSE did not complete in time')
      const chunk = await reader.read()
      if (chunk.done) break
      text += decoder.decode(chunk.value)
    }
    controller.abort()

    const types = text
      .split('\n')
      .filter((line) => line.startsWith('event: '))
      .map((line) => line.slice(7).trim())
    assert.ok(types.includes('run.started'))
    assert.ok(types.includes('token'))
    assert.ok(types.includes('completed'))

    const get = await fetch(base + '/api/agent/runs/get', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ spaceId: 'home', data: { runId: started.run.id } }),
    })
    const snapshot = (await get.json()) as { run: { status: string; text: string } }
    assert.equal(snapshot.run.status, 'completed')
    assert.equal(snapshot.run.text, '好，先看看家里有什么。')
  } finally {
    app.agent.close()
    app.server.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('agent HTTP rejects a non-member', async () => {
  const { dir, app, base } = await setup()
  try {
    const other = 'b'.repeat(32)
    const response = await fetch(base + '/api/agent/runs/start', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + signSession(other, SECRET),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        spaceId: 'home',
        data: { text: '你好', clientRequestId: 'r-http-2' },
      }),
    })
    assert.equal(response.status, 403)
  } finally {
    app.agent.close()
    app.server.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('the food page and Agent share the same pantry over HTTP', async () => {
  const { dir, app, base } = await setup()
  const send = async (route: string, data: Record<string, unknown>) => {
    const response = await fetch(base + route, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ spaceId: 'home', ...data }),
    })
    assert.equal(response.status, 200)
    return response.json() as Promise<any>
  }
  try {
    const update = (present: boolean) =>
      send('/api/execute', {
        command: 'pantry.set',
        data: { names: ['西红柿'], present },
      })
    const inventory = () => send('/api/agent/quick', { data: { action: 'inventory' } })
    const added = await update(true)
    assert.deepEqual(added.space.pantry, [{ name: '番茄', present: true }])
    assert.deepEqual((await inventory()).card.items, added.space.pantry)
    const used = await update(false)
    assert.deepEqual(used.space.pantry, [{ name: '番茄', present: false }])
    assert.deepEqual((await inventory()).card.items, [])
  } finally {
    app.agent.close()
    app.server.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('agent HTTP applies a plan proposal and returns a redacted space', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'agent-plan-http-'))
  const space = createSpace('home', '我们的小家', ACTOR, '我')
  space.dishes = [
    {
      id: 'd1',
      name: '番茄炒蛋',
      category: '家常',
      minutes: 15,
      servings: 2,
      ingredients: [{ name: '鸡蛋', qty: 4, unit: '个' }],
      steps: ['炒熟'],
      tags: [],
      allergens: [],
      verified: true,
      photo: '',
      source: 'manual',
      revision: 1,
    },
  ]
  space.meals = [
    {
      id: 'm1',
      name: '晚餐',
      date: day(Date.now()),
      servings: 2,
      diners: [ACTOR],
      creatorId: ACTOR,
      status: 'collecting',
      selections: {},
      dishes: [],
      avoids: [],
      allergies: [],
      revision: 1,
    },
  ]
  const plan = { summary: '清淡一餐', checks: [], dishes: [{ id: 'd1', reason: '家里有' }] }
  const app = createServer({
    env: {
      WECHAT_APP_ID: 'wx' + '0'.repeat(16),
      WECHAT_APP_SECRET: 'test-only',
      SESSION_SECRET: SECRET,
      DATA_DIR: dir,
      STORAGE_DIR: path.join(dir, 'images'),
      AGENT_ENABLED: '1',
      AGENT_DAILY_RUNS: '60',
    },
    fetcher: async () => ({ ok: true, json: async () => ({ openid: 'openid-1' }) }),
    agentModels: {
      concierge: new ScriptedModel([
        [functionCall('plan_meal', { mealId: 'm1', text: '清淡点' }, { callId: 'c1' })],
        [assistantMessage('挑好了。')],
      ]),
      planner: new ScriptedModel([[functionCall('submit_plan', plan, { callId: 'p1' })]]),
      photo: new ScriptedModel([]),
    },
  })
  await app.store.create(space)
  await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + app.server.address().port
  try {
    const start = await fetch(base + '/api/agent/runs/start', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        spaceId: 'home',
        data: { text: '今晚清淡点', clientRequestId: 'r-plan-http' },
      }),
    })
    const started = (await start.json()) as { run: { id: string } }
    let run: any = null
    for (let index = 0; index < 60; index++) {
      const response = await fetch(base + '/api/agent/runs/get', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ spaceId: 'home', data: { runId: started.run.id } }),
      })
      run = ((await response.json()) as { run: any }).run
      if (run.status === 'completed' || run.status === 'failed') break
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    assert.equal(run.status, 'completed')
    const card = run.cards.find((item: { type: string }) => item.type === 'plan')
    assert.ok(card)
    const apply = await fetch(base + '/api/agent/proposals/apply', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        spaceId: 'home',
        data: { proposalId: card.proposalId, mealId: 'm1', requestId: 'apply-http' },
      }),
    })
    const applied = (await apply.json()) as { ok: boolean; space: any }
    assert.equal(applied.ok, true)
    assert.equal(Object.keys(applied.space.receipts).length, 0)
    assert.deepEqual(applied.space.meals[0].selections[ACTOR], ['d1'])
    const raw = await app.store.get('home')
    assert.deepEqual(raw.meals[0].selections[ACTOR], ['d1'])
  } finally {
    app.agent.close()
    app.server.close()
    await rm(dir, { recursive: true, force: true })
  }
})
