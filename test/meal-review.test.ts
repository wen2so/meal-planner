import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { copy, execute } from '../src/domain/index.ts'
import { mealReviewContext } from '../src/domain/meal-review.ts'
import { sampleSpace } from './fixture.ts'
const require = createRequire(import.meta.url)
const { createMealReviewer } = require('../server/meal-review.js')
const { makeMealReviewModel, parseMealReview } = require('../server/meal-review-model.js')
const { createHandler } = require('../server/handler.js')
const { createServer } = require('../server/index.js')
const { signSession } = require('../server/auth.js')

function setup() {
  let space = sampleSpace(),
    counter = 0
  const actor = space.members[0].id
  const env = { now: 1792627200000, id: () => 'review-' + ++counter, random: () => 0 }
  space = execute(
    space,
    actor,
    'meal.create',
    {
      name: '晚餐',
      date: '2026-10-22',
      diners: [actor],
      dishIds: [space.dishes[1].id],
      servings: 4,
    },
    env
  ).space
  let tail: Promise<unknown> = Promise.resolve()
  const store = {
    get: async () => copy(space),
    update: (
      _id: string,
      change: (s: typeof space) => { space: typeof space; result?: unknown }
    ) => {
      const task = tail.then(() => {
        const out = change(copy(space))
        space = out.space
        return out
      })
      tail = task.catch(() => {})
      return task
    },
  }
  const input = { mealId: space.meals[0].id, revision: space.meals[0].revision }
  const output = {
    summary: '这餐可以结合已有口味安排。',
    strengths: ['菜谱已提供食材。'],
    suggestions: [{ text: '查看缺料后再采购。', dishIds: [space.dishes[1].id] }],
    limitations: [],
  }
  return { store, actor, env, input, output }
}
test('review context scales ingredients, keeps hard checks and omits identity fields', async () => {
  const { store, actor, input, env } = setup(),
    s = await store.get()
  const context = mealReviewContext(s, actor, input, env.now)
  assert.equal(context.servings, 4)
  assert.equal(context.dinersCount, 1)
  const source = s.dishes.find((d) => d.id === context.dishes[0].id)!
  assert.equal(
    context.dishes[0].ingredients[0].qty,
    (source.ingredients[0].qty * 4) / source.servings
  )
  assert.ok(!JSON.stringify(context).includes(actor))
  assert.ok(!JSON.stringify(context).includes('openid'))
  s.members[0].allergies = ['未知过敏原']
  assert.ok(mealReviewContext(s, actor, input, env.now).hardChecks.length)
  assert.throws(() => mealReviewContext(s, 'outsider', input, env.now), /尚未加入/)
})
test('concurrent requests reuse one generation and changes invalidate the result', async () => {
  const { store, actor, input, env, output } = setup()
  let calls = 0,
    release!: () => void
  const blocked = new Promise<void>((resolve) => {
    release = resolve
  })
  const reviewer = createMealReviewer(
    store,
    async () => {
      calls++
      await blocked
      return output
    },
    { now: () => env.now }
  )
  await Promise.all([reviewer.start('space', actor, input), reviewer.start('space', actor, input)])
  assert.equal(calls, 1)
  release()
  await reviewer.waitForIdle()
  const first = await reviewer.get('space', actor, input)
  assert.equal(first.status, 'done')
  await reviewer.start('space', actor, input)
  assert.equal(calls, 1)
  await store.update('space', (s) =>
    execute(s, actor, 'meal.confirm', { mealId: input.mealId, revision: input.revision }, env)
  )
  const confirmed = { ...input, revision: input.revision + 1 }
  await reviewer.start('space', actor, confirmed)
  assert.equal(calls, 1)
  await store.update('space', (s) => {
    s.meals[0].servings = 5
    s.meals[0].revision++
    return { space: s }
  })
  assert.equal(
    (await reviewer.get('space', actor, { ...input, revision: input.revision + 2 })).status,
    'missing'
  )
  await assert.rejects(() => reviewer.get('space', 'outsider', input), /尚未加入/)
})
test('failed reviews preserve menu data and retries have a separate daily quota', async () => {
  const { store, actor, input, env } = setup()
  const before = await store.get()
  const reviewer = createMealReviewer(
    store,
    async () => {
      throw new Error('model unavailable')
    },
    { now: () => env.now, dailyLimit: 1 }
  )
  await reviewer.start('space', actor, input)
  await reviewer.waitForIdle()
  assert.equal((await reviewer.get('space', actor, input)).status, 'failed')
  assert.deepEqual((await store.get()).meals, before.meals)
  await assert.rejects(
    () => reviewer.start('space', actor, { ...input, retry: true }),
    /额度已用完/
  )
})
test('model transport sends only context and rejects invented references and unsupported claims', async () => {
  const { store, actor, input, env, output } = setup()
  const context = mealReviewContext(await store.get(), actor, input, env.now)
  assert.throws(
    () =>
      parseMealReview(
        JSON.stringify({ ...output, suggestions: [{ text: '换菜', dishIds: ['invented'] }] }),
        context
      ),
    /引用/
  )
  assert.throws(
    () =>
      parseMealReview(JSON.stringify({ ...output, summary: '保证过敏安全，放心食用。' }), context),
    /无法核实/
  )
  let requestBody = ''
  const model = makeMealReviewModel(
    { AI_BASE_URL: 'https://model.test/v1', AI_MODEL: 'mock', AI_API_KEY: 'test-only' },
    async (_url: string, options: { body: string }) => {
      requestBody = options.body
      return {
        ok: true,
        json: async () => ({ choices: [{ message: { content: JSON.stringify(output) } }] }),
      }
    }
  )
  const result = await model(context)
  assert.equal(result.summary, output.summary)
  assert.ok(!requestBody.includes('test-only'))
  assert.ok(!requestBody.includes(actor))
})
test(
  'confirming an enabled meal schedules review without changing the confirmation result',
  { timeout: 3000 },
  async () => {
    const { store, actor, input, env, output } = setup()
    await store.update('space', (s) => {
      s.aiReviewEnabled = true
      return { space: s }
    })
    let invoked!: () => void
    const called = new Promise<void>((resolve) => {
      invoked = resolve
    })
    const reviewer = createMealReviewer(
      store,
      async () => {
        invoked()
        return output
      },
      { now: () => env.now }
    )
    const handler = createHandler(
      store,
      async () => ({}),
      () => env,
      reviewer
    )
    const result = await handler(
      {
        action: 'execute',
        spaceId: 'space',
        command: 'meal.confirm',
        data: { mealId: input.mealId, revision: input.revision },
      },
      actor
    )
    assert.equal(result.space.meals[0].status, 'cooking')
    await called
    await reviewer.waitForIdle()
    const next = { ...input, revision: input.revision + 1 }
    assert.equal((await reviewer.get('space', actor, next)).status, 'done')
  }
)

test(
  'interrupted tasks can resume and a late result cannot overwrite the newer attempt',
  { timeout: 3000 },
  async () => {
    const { store, actor, input, env, output } = setup()
    let clock = env.now,
      release!: () => void
    const blocked = new Promise<void>((resolve) => {
      release = resolve
    })
    const first = createMealReviewer(
      store,
      async () => {
        await blocked
        return { ...output, summary: '旧任务结果。' }
      },
      { now: () => clock }
    )
    await first.start('space', actor, input)
    clock += 90001
    const resumed = createMealReviewer(
      store,
      async () => ({ ...output, summary: '新任务结果。' }),
      { now: () => clock }
    )
    assert.equal((await resumed.get('space', actor, input)).status, 'failed')
    await resumed.start('space', actor, { ...input, retry: true })
    await resumed.waitForIdle()
    release()
    await first.waitForIdle()
    assert.equal((await resumed.get('space', actor, input)).summary, '新任务结果。')
  }
)

test(
  'HTTP review endpoints enforce membership and return saved results without private receipts',
  { timeout: 10000 },
  async () => {
    const fixture = setup(),
      s = await fixture.store.get()
    const actor = 'a'.repeat(32)
    s.ownerId = actor
    s.members[0].id = actor
    s.meals[0].creatorId = actor
    s.meals[0].diners = [actor]
    s.meals[0].selections = { [actor]: Object.values(s.meals[0].selections).flat() }
    const dir = await mkdtemp(join(tmpdir(), 'meal-review-http-'))
    const secret = 'local-test-session-secret-at-least-24'
    const app = createServer({
      env: {
        WECHAT_APP_ID: 'local-test',
        WECHAT_APP_SECRET: 'local-test',
        SESSION_SECRET: secret,
        DATA_DIR: dir,
        AI_BASE_URL: 'https://model.test/v1',
        AI_MODEL: 'local-mock',
        AI_API_KEY: 'local-test-key',
      },
      fetcher: async () => ({
        ok: true,
        json: async () => ({ choices: [{ message: { content: JSON.stringify(fixture.output) } }] }),
      }),
    })
    try {
      await app.store.create(s)
      await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done))
      const port = app.server.address().port
      const call = async (path: string, actor: string) => {
        const response = await fetch('http://127.0.0.1:' + port + '/api/meal/review' + path, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + signSession(actor, secret),
          },
          body: JSON.stringify({ spaceId: s.id, data: fixture.input }),
        })
        return { status: response.status, data: (await response.json()) as any }
      }
      assert.equal((await call('', 'b'.repeat(32))).status, 403)
      assert.equal((await call('', actor)).data.review.status, 'running')
      await app.reviewer.waitForIdle()
      const result = await call('/get', actor)
      assert.equal(result.data.review.status, 'done')
      assert.equal(result.data.review.summary, fixture.output.summary)
      assert.equal(result.data.receipts, undefined)
      assert.equal(result.data.review.attempt, undefined)
    } finally {
      await app.reviewer.waitForIdle()
      if (app.server.listening) await new Promise<void>((done) => app.server.close(done))
      assert.ok(resolve(dir).startsWith(join(resolve(tmpdir()), 'meal-review-http-')))
      await rm(dir, { recursive: true, force: true })
    }
  }
)

test(
  'completing a meal while its review runs keeps polling the matching menu result',
  { timeout: 3000 },
  async () => {
    const { store, actor, input, env, output } = setup()
    let release!: () => void
    const blocked = new Promise<void>((resolve) => {
      release = resolve
    })
    const reviewer = createMealReviewer(
      store,
      async () => {
        await blocked
        return output
      },
      { now: () => env.now }
    )
    await reviewer.start('space', actor, input)
    await store.update('space', (s) =>
      execute(s, actor, 'meal.confirm', { mealId: input.mealId, revision: input.revision }, env)
    )
    await store.update('space', (s) =>
      execute(
        s,
        actor,
        'meal.complete',
        { mealId: input.mealId, revision: s.meals[0].revision, consumed: [], feedback: '' },
        env
      )
    )
    assert.equal((await reviewer.get('space', actor, input)).status, 'running')
    release()
    await reviewer.waitForIdle()
    assert.equal((await reviewer.get('space', actor, input)).status, 'done')
  }
)
