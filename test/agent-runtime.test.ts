import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createSpace, day } from '../src/domain/index.ts'
import type { Space } from '../src/domain/index.ts'

const require = createRequire(import.meta.url)
const requireServer = createRequire(path.join(process.cwd(), 'server', 'package.json'))
const { createRuntime } = require('../server/agent-lib/src/index.js') as {
  createRuntime: (options: Record<string, unknown>) => {
    enabled: boolean
    handle: (action: string, body: Record<string, unknown>, actorId: string) => Promise<any>
    waitForIdle: () => Promise<void>
    close: () => void
  }
}
const { FileStore } = require('../server/store.js') as {
  FileStore: new (dir: string) => {
    get: (id: string) => Promise<Space>
    create: (space: Space) => Promise<unknown>
    update: (id: string, change: (space: Space) => { space: Space }) => Promise<unknown>
  }
}
const { ScriptedModel, assistantMessage, functionCall } = requireServer(
  '@openai/agents/testing'
) as {
  ScriptedModel: new (steps: unknown[]) => unknown
  assistantMessage: (text: string) => unknown
  functionCall: (name: string, args: unknown, options?: { callId?: string }) => unknown
}

const ACTOR = 'a'.repeat(32)
const NOW = Date.now()

function spaceWith(status: 'collecting' | 'cooking'): Space {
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
  space.batches = [
    {
      id: 'b1',
      name: '鸡蛋',
      qty: 8,
      unit: '个',
      place: '冷藏',
      expiresOn: '',
      createdAt: NOW,
    },
  ]
  space.pantry = [
    { name: '鸡蛋', present: true },
    { name: '番茄', present: false },
  ]
  space.meals = [
    {
      id: 'm1',
      name: '晚餐',
      date: day(NOW),
      servings: 2,
      diners: [ACTOR],
      creatorId: ACTOR,
      status,
      selections: {},
      dishes: status === 'cooking' ? [space.dishes[0]] : [],
      avoids: [],
      allergies: [],
      revision: 1,
    },
  ]
  return space
}

async function setup(
  steps: unknown[],
  status: 'collecting' | 'cooking' = 'collecting',
  plannerSteps: unknown[] = [],
  photoSteps: unknown[] = [],
  now = Date.now
) {
  const dir = await mkdtemp(path.join(tmpdir(), 'agent-runtime-'))
  const store = new FileStore(path.join(dir, 'spaces'))
  await store.create(spaceWith(status))
  const model = new ScriptedModel(steps)
  const runtime = createRuntime({
    store,
    storage: { read: async () => Buffer.from([0xff, 0xd8, 0xff, 0xe0]) },
    env: {
      AGENT_ENABLED: '1',
      AGENT_DAILY_RUNS: '60',
      AGENT_MAX_TURNS: '4',
      AGENT_VERSION: 'test',
    },
    now,
    makeEnv: () => ({ now: now(), id: () => crypto.randomUUID(), random: () => 0.5 }),
    dataDir: dir,
    models: {
      concierge: model,
      planner: new ScriptedModel(plannerSteps),
      photo: new ScriptedModel(photoSteps),
    },
  })
  return { dir, store, runtime }
}

async function runFor(runtime: any, text: string, requestId: string) {
  const started = await runtime.handle(
    'agent.runs.start',
    { spaceId: 'home', data: { text, clientRequestId: requestId } },
    ACTOR
  )
  await runtime.waitForIdle()
  return runtime.handle(
    'agent.runs.get',
    { spaceId: 'home', data: { runId: started.run.id } },
    ACTOR
  )
}

test('agent runs a read tool and returns the final text', async () => {
  const { dir, runtime } = await setup([
    [functionCall('get_home_context', {}, { callId: 'c1' })],
    [assistantMessage('今天还没安排晚饭。')],
  ])
  try {
    const result = await runFor(runtime, '今天怎么安排？', 'r1')
    assert.equal(result.run.status, 'completed')
    assert.equal(result.run.text, '今天还没安排晚饭。')
  } finally {
    runtime.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('agent lists the same present and used-up ingredients as the pantry', async () => {
  const { dir, runtime } = await setup([
    [functionCall('get_inventory', {}, { callId: 'all' })],
    [assistantMessage('有鸡蛋。')],
    [functionCall('get_inventory', { present: false }, { callId: 'used' })],
    [assistantMessage('番茄用完了。')],
  ])
  try {
    const inventory = await runFor(runtime, '冰箱里为什么没有食材记录？', 'inventory')
    assert.equal(inventory.run.status, 'completed')
    assert.deepEqual(inventory.run.cards[0]?.items, [{ name: '鸡蛋', present: true }])

    const used = await runFor(runtime, '什么用完了？', 'used')
    assert.equal(used.run.status, 'completed')
    assert.deepEqual(used.run.cards[0]?.items, [{ name: '番茄', present: false }])
  } finally {
    runtime.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('agent adds a dish to the current meal and writes a receipt', async () => {
  const { dir, store, runtime } = await setup([
    [functionCall('set_meal_selection', { mealId: 'm1', dishIds: ['d1'] }, { callId: 'c1' })],
    [assistantMessage('加好了。')],
  ])
  try {
    const result = await runFor(runtime, '把番茄炒蛋加进今晚', 'r2')
    assert.equal(result.run.status, 'completed')
    assert.equal(result.run.cards[0]?.type, 'receipt')
    const space = await store.get('home')
    assert.deepEqual(space.meals[0].selections[ACTOR], ['d1'])
  } finally {
    runtime.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('approval-required tool records the meal without deducting food', async () => {
  const { dir, store, runtime } = await setup(
    [
      [functionCall('complete_meal', { mealId: 'm1' }, { callId: 'c1' })],
      [assistantMessage('这顿记好了。')],
    ],
    'cooking'
  )
  try {
    const paused = await runFor(runtime, '把吃过的饭记下来', 'r3')
    assert.equal(paused.run.status, 'waiting_approval')
    assert.equal(paused.run.approvals.length, 1)
    const approval = paused.run.approvals[0]
    const decisions = Object.fromEntries(
      approval.items.map((item: { decisionId: string }) => [item.decisionId, true])
    )
    await runtime.handle(
      'agent.runs.approve',
      { spaceId: 'home', data: { runId: paused.run.id, approvalId: approval.id, decisions } },
      ACTOR
    )
    await runtime.waitForIdle()
    const finished = await runtime.handle(
      'agent.runs.get',
      { spaceId: 'home', data: { runId: paused.run.id } },
      ACTOR
    )
    assert.equal(finished.run.status, 'completed')
    const space = await store.get('home')
    assert.equal(space.meals[0].status, 'completed')
    assert.equal(space.batches[0].qty, 8)
    assert.deepEqual(space.pantry, [
      { name: '鸡蛋', present: true },
      { name: '番茄', present: false },
    ])
  } finally {
    runtime.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('rejecting an approval leaves the meal and stock unchanged', async () => {
  const { dir, store, runtime } = await setup(
    [
      [functionCall('complete_meal', { mealId: 'm1' }, { callId: 'c1' })],
      [assistantMessage('那就先不扣。')],
    ],
    'cooking'
  )
  try {
    const paused = await runFor(runtime, '吃完了', 'r4')
    const approval = paused.run.approvals[0]
    const decisions = Object.fromEntries(
      approval.items.map((item: { decisionId: string }) => [item.decisionId, false])
    )
    await runtime.handle(
      'agent.runs.approve',
      { spaceId: 'home', data: { runId: paused.run.id, approvalId: approval.id, decisions } },
      ACTOR
    )
    await runtime.waitForIdle()
    const space = await store.get('home')
    assert.equal(space.meals[0].status, 'cooking')
    assert.equal(space.batches[0].qty, 8)
  } finally {
    runtime.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('agent creates a plan proposal and applies it', async () => {
  const plan = {
    summary: '清淡一餐',
    checks: [],
    dishes: [
      { id: 'd1', reason: '家里正好有鸡蛋' },
      {
        recipe: {
          name: '蒸茄子',
          category: '素菜',
          description: '茄子蒸软拌着吃。',
          steps: ['切茄子。', '蒸熟。', '调味。'],
        },
      },
    ],
  }
  const { dir, store, runtime } = await setup(
    [
      [functionCall('plan_meal', { mealId: 'm1', text: '清淡点' }, { callId: 'c1' })],
      [assistantMessage('给你挑了一道。')],
    ],
    'collecting',
    [[functionCall('submit_plan', plan, { callId: 'p1' })]]
  )
  try {
    await store.update('home', (space) => {
      space.dishes.push({ ...space.dishes[0], id: 'd2', name: '鸡蛋羹' })
      space.members.push({
        id: 'other',
        name: '家人',
        role: 'member',
        allergies: [],
        preferences: [],
      })
      space.meals[0].diners.push('other')
      space.meals[0].selections[ACTOR] = ['d2']
      return { space }
    })
    const result = await runFor(runtime, '今晚清淡点', 'r5')
    assert.equal(result.run.status, 'completed')
    const card = result.run.cards.find((item: { type: string }) => item.type === 'plan')
    assert.ok(card)
    await store.update('home', (space) => {
      space.meals[0].selections.other = ['d1']
      space.meals[0].revision++
      return { space }
    })
    const apply = () =>
      runtime.handle(
        'agent.proposals.apply',
        {
          spaceId: 'home',
          data: { proposalId: card.proposalId, dishIds: ['d1'] },
        },
        ACTOR
      )
    await Promise.all([apply(), apply()])
    const space = await store.get('home')
    assert.deepEqual(space.meals[0].selections[ACTOR], ['d2', 'd1'])
    assert.deepEqual(space.meals[0].selections.other, ['d1'])
    assert.equal(space.meals[0].candidates?.length || 0, 0)
    assert.equal(space.meals[0].revision, 3)
  } finally {
    runtime.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('a reopened chat drops expired approval requests and accepts a new message', async () => {
  let now = NOW
  const { dir, runtime, store } = await setup(
    [
      [functionCall('complete_meal', { mealId: 'm1' }, { callId: 'approval' })],
      [assistantMessage('收到，继续说。')],
    ],
    'cooking',
    [],
    [],
    () => now
  )
  try {
    const paused = await runFor(runtime, '吃过了', 'pause')
    assert.equal(paused.run.status, 'waiting_approval')
    now = paused.run.approvals[0].expiresAt + 1000
    const detail = await runtime.handle(
      'agent.conversations.get',
      { spaceId: 'home', data: { conversationId: paused.run.conversationId } },
      ACTOR
    )
    assert.equal(detail.run, undefined)
    const expired = await runtime.handle(
      'agent.runs.get',
      { spaceId: 'home', data: { runId: paused.run.id } },
      ACTOR
    )
    assert.equal(expired.run.error.code, 'APPROVAL_EXPIRED')
    assert.deepEqual(expired.run.approvals, [])
    assert.equal((await runFor(runtime, '再聊聊', 'after-expiry')).run.status, 'completed')
    assert.equal((await store.get('home')).meals[0].status, 'cooking')
  } finally {
    runtime.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('photo intake returns a stock draft card', async () => {
  const draft = {
    summary: '看清楚这些食材了',
    checks: [],
    items: [{ name: '鸡蛋' }],
  }
  const { dir, runtime } = await setup(
    [],
    'collecting',
    [],
    [[functionCall('submit_stock', draft, { callId: 'p1' })]]
  )
  try {
    const started = await runtime.handle(
      'agent.intake',
      {
        spaceId: 'home',
        data: {
          photo: 'spaces/home/' + ACTOR + '/photo.jpg',
          text: '买了两斤鸡蛋',
          clientRequestId: 'r-photo',
        },
      },
      ACTOR
    )
    await runtime.waitForIdle()
    const got = await runtime.handle(
      'agent.runs.get',
      { spaceId: 'home', data: { runId: started.run.id } },
      ACTOR
    )
    assert.equal(got.run.status, 'completed')
    assert.equal(got.run.cards[0]?.type, 'stockDraft')
    assert.deepEqual(got.run.cards[0]?.items, [{ name: '鸡蛋' }])
  } finally {
    runtime.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('the recipe photo route adds an editable draft to the open conversation', async () => {
  const recipe = {
    name: '清蒸南瓜',
    category: '素菜',
    description: '蒸好的南瓜香甜软糯。',
    steps: ['把南瓜洗净切块。', '上锅蒸至熟软。', '取出装盘。'],
  }
  const { dir, runtime, store } = await setup(
    [[assistantMessage('把照片发给我。')]],
    'collecting',
    [],
    [[functionCall('submit_recipe', { recipe, checks: [] }, { callId: 'r1' })]]
  )
  try {
    const chat = await runFor(runtime, '想整理菜谱', 'recipe-chat')
    const photo = 'spaces/home/' + ACTOR + '/recipe.jpg'
    const started = await runtime.handle(
      'agent.intake',
      {
        spaceId: 'home',
        data: {
          conversationId: chat.run.conversationId,
          photo,
          photoKind: 'recipe',
          clientRequestId: 'recipe-photo',
        },
      },
      ACTOR
    )
    await runtime.waitForIdle()
    const got = await runtime.handle(
      'agent.runs.get',
      { spaceId: 'home', data: { runId: started.run.id } },
      ACTOR
    )
    assert.equal(got.run.status, 'completed')
    assert.equal(started.conversation.id, chat.run.conversationId)
    assert.equal(got.run.cards[0]?.type, 'recipeDraft')
    assert.deepEqual(got.run.cards[0]?.recipe, { ...recipe, photo })
    assert.equal((await store.get('home')).dishes.length, 1)
  } finally {
    runtime.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('explicit new conversation does not reuse the latest one', async () => {
  const { dir, runtime } = await setup([
    [assistantMessage('第一段。')],
    [assistantMessage('第二段。')],
  ])
  try {
    const first = await runtime.handle(
      'agent.runs.start',
      { spaceId: 'home', data: { text: '第一句', clientRequestId: 'c-first' } },
      ACTOR
    )
    await runtime.waitForIdle()
    const second = await runtime.handle(
      'agent.runs.start',
      {
        spaceId: 'home',
        data: { text: '第二句', clientRequestId: 'c-second', newConversation: true },
      },
      ACTOR
    )
    await runtime.waitForIdle()
    assert.notEqual(second.conversation.id, first.conversation.id)
  } finally {
    runtime.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('create_meal uses the space members instead of model-supplied diners', async () => {
  const { dir, store, runtime } = await setup([
    [functionCall('create_meal', { name: '夜宵' }, { callId: 'c1' })],
    [assistantMessage('夜宵安排好了。')],
  ])
  try {
    const result = await runFor(runtime, '再加一顿夜宵', 'r-create')
    assert.equal(result.run.status, 'completed')
    const space = await store.get('home')
    assert.equal(space.meals.length, 2)
    assert.deepEqual(space.meals[0].diners, [ACTOR])
  } finally {
    runtime.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('reusing a client request id returns the same run', async () => {
  const { dir, runtime } = await setup([[assistantMessage('好。')]])
  try {
    const first = await runFor(runtime, '你好', 'same-id')
    const second = await runtime.handle(
      'agent.runs.start',
      { spaceId: 'home', data: { text: '你好', clientRequestId: 'same-id' } },
      ACTOR
    )
    assert.equal(second.run.id, first.run.id)
    const detail = await runtime.handle(
      'agent.conversations.get',
      { spaceId: 'home', data: { conversationId: first.run.conversationId } },
      ACTOR
    )
    assert.equal(
      detail.messages.filter((message: { role: string }) => message.role === 'user').length,
      1
    )
  } finally {
    runtime.close()
    await rm(dir, { recursive: true, force: true })
  }
})
