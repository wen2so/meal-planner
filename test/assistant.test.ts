import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { sampleSpace } from './fixture.ts'
import { assistantContext } from '../src/domain/assistant.ts'
const require = createRequire(import.meta.url)
const { FileStore } = require('../server/store.js')
const { createAssistant } = require('../server/assistant.js')
const { parseAssistant } = require('../server/assistant-model.js')
const { createHandler } = require('../server/handler.js')
test('applying an assistant plan is atomic, keeps recipe edits and blocks old clients from changing candidates', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'meal-apply-'))
  try {
    const store = new FileStore(path.join(dir, 'spaces')),
      s = sampleSpace(),
      actor = s.members[0].id
    s.members.forEach((m) => {
      m.preferences = []
      m.allergies = []
    })
    await store.create(s)
    const model = async () => ({
      summary: '新搭配',
      checks: [],
      dishes: [{ recipe: { ...s.dishes[0], name: '新菜' } }],
    })
    const assistant = createAssistant(store, path.join(dir, 'jobs'), model)
    const task = await assistant.start(s.id, actor, {
      kind: 'meal.plan',
      diners: [actor],
      servings: 2,
    })
    await assistant.waitForIdle()
    let n = 0
    const handle = createHandler(
      store,
      async () => null,
      () => ({ now: Date.now(), id: () => 'apply-' + ++n, random: () => 0 }),
      undefined,
      assistant
    )
    const data = {
      name: '晚餐',
      taskId: task.id,
      dishIds: ['ai-0'],
      requestId: 'one',
      recipeEdits: { 'ai-0': { name: '我家的新菜' } },
    }
    assert.equal((await handle({ action: 'bootstrap', spaceId: s.id }, actor)).protocolVersion, 2)
    const first = await handle(
      {
        action: 'execute',
        spaceId: s.id,
        protocolVersion: 2,
        command: 'meal.applyPlan',
        data: structuredClone(data),
      },
      actor
    )
    assert.equal(first.space.dishes.length, s.dishes.length)
    assert.equal(first.space.meals[0].candidates[0].name, '我家的新菜')
    assert.equal(first.space.meals[0].candidates[0].verified, false)
    const again = await handle(
      {
        action: 'execute',
        spaceId: s.id,
        protocolVersion: 2,
        command: 'meal.applyPlan',
        data: structuredClone(data),
      },
      actor
    )
    assert.equal(again.result, first.result)
    assert.equal(again.space.meals.length, 1)
    await assert.rejects(
      handle(
        {
          action: 'execute',
          spaceId: s.id,
          command: 'meal.confirm',
          data: { mealId: first.result, revision: 1 },
        },
        actor
      ),
      /更新小程序/
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
test('assistant jobs cache, isolate users, enforce quotas, recover interrupted work and reject stale proposals', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'meal-assistant-'))
  try {
    const store = new FileStore(path.join(dir, 'spaces')),
      s = sampleSpace(),
      actor = s.members[0].id
    await store.create(s)
    let calls = 0,
      at = Date.now()
    const model = Object.assign(
      async () => {
        calls++
        return { summary: '这一餐', checks: [], dishes: [{ id: s.dishes[1].id, reason: '家常菜' }] }
      },
      { version: 'test-1' }
    )
    const assistant = createAssistant(store, path.join(dir, 'jobs'), model, {
      now: () => at,
      dailyLimit: 3,
    })
    const input = { kind: 'meal.plan', diners: [actor], servings: 1 }
    const first = await assistant.start(s.id, actor, input)
    await assistant.waitForIdle()
    assert.equal((await assistant.get(s.id, actor, first.id)).status, 'done')
    await assistant.start(s.id, actor, input)
    assert.equal(calls, 1)
    const dinner = await assistant.start(s.id, actor, { ...input, mealName: '晚餐' })
    await assistant.waitForIdle()
    assert.notEqual(dinner.id, first.id)
    await assert.rejects(assistant.get(s.id, s.members[1].id, first.id), /找不到/)
    assert.equal(JSON.stringify(await assistant.get(s.id, actor, first.id)).includes(actor), false)
    await assistant.start(s.id, actor, { ...input, text: '清淡一点' })
    await assistant.waitForIdle()
    await assert.rejects(assistant.start(s.id, actor, { ...input, text: '再换' }), /次数/)
    await store.update(s.id, (current) => {
      current.inventoryRevision = 1
      return { space: current }
    })
    await assert.rejects(assistant.proposal(s.id, actor, first.id), /资料或食材已变化/)
    at += 8 * 86400000
    await assert.rejects(assistant.get(s.id, actor, first.id), /过期/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
test('single swap preserves untouched dishes and does not mutate the space or inventory', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'meal-swap-'))
  try {
    const s = sampleSpace(),
      actor = s.members[0].id,
      store = new FileStore(path.join(dir, 'spaces'))
    await store.create(s)
    let round = 0
    const model = async () => ({
      summary: '搭配',
      checks: [],
      dishes:
        ++round === 1 ? [{ id: s.dishes[0].id }, { id: s.dishes[1].id }] : [{ id: s.dishes[2].id }],
    })
    const assistant = createAssistant(store, path.join(dir, 'jobs'), model)
    const first = await assistant.start(s.id, actor, { kind: 'meal.plan' })
    await assistant.waitForIdle()
    const next = await assistant.start(s.id, actor, {
      kind: 'meal.plan',
      previousTaskId: first.id,
      swapId: s.dishes[0].id,
    })
    await assistant.waitForIdle()
    const result = await assistant.get(s.id, actor, next.id)
    assert.deepEqual(
      result.output.dishes.map((d) => d.id),
      [s.dishes[2].id, s.dishes[1].id]
    )
    assert.deepEqual((await store.get(s.id)).batches, s.batches)
    assert.equal((await store.get(s.id)).meals.length, 0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
test('stock parsing preserves unknown quantities and ignores model-supplied authority fields', () => {
  const s = sampleSpace(),
    actor = s.members[0].id
  const context = assistantContext(s, actor, { kind: 'stock.parse' }, Date.now())
  const out = parseAssistant(
    {
      summary: '食材',
      checks: [],
      actorId: 'forged',
      items: [{ name: '番茄', qty: null, unit: 'g' }],
    },
    context
  )
  assert.equal(out.items[0].qty, undefined)
  assert.equal(out.actorId, undefined)
  const unknownUnit = parseAssistant({ items: [{ name: '番茄', qty: 1, unit: '斤' }] }, context)
  assert.equal(unknownUnit.items[0].qty, undefined)
  assert.match(unknownUnit.checks[0], /数量和单位/)
  const recipeContext = assistantContext(s, actor, { kind: 'recipe.draft' }, Date.now())
  const draft = parseAssistant(
    {
      recipe: {
        name: '新菜',
        verified: true,
        photo: 'https://evil.invalid/x.jpg',
        ingredients: [],
      },
    },
    recipeContext
  )
  assert.equal(draft.recipe.verified, false)
  assert.equal(draft.recipe.photo, '')
  const unknownRecipe = parseAssistant(
    { recipe: { name: '新菜', ingredients: [{ name: '番茄', qty: 1, unit: '斤' }] } },
    recipeContext
  )
  assert.equal(unknownRecipe.recipe.ingredients[0].qty, 0)
  assert.throws(
    () => parseAssistant({ recipe: { name: '新菜', steps: ['长'.repeat(501)] } }, recipeContext),
    /配方内容过长/
  )
})
