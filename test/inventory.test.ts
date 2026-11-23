import { test } from 'node:test'
import assert from 'node:assert/strict'
import { day, execute } from '../src/domain/index.ts'
import { pantryItems } from '../src/domain/pantry.ts'
import { sampleSpace } from './fixture.ts'

const actor = 'sample-me'
const env = { now: Date.now(), id: () => 'meal', random: () => 0 }

test('the pantry seeds once from usable batch names, merges aliases, and restores an item by name', () => {
  const space = sampleSpace()
  delete space.pantry
  space.batches = [
    { ...space.batches[0], name: '西红柿' },
    { ...space.batches[1], name: '番茄' },
    { ...space.batches[2], name: '过期食材', expiresOn: day(env.now - 86400000) },
  ]
  assert.deepEqual(pantryItems(space, env.now), [{ name: '番茄', present: true }])
  const used = execute(space, actor, 'pantry.set', { names: ['番茄'], present: false }, env).space
  assert.deepEqual(pantryItems(used, env.now), [{ name: '番茄', present: false }])
  const restored = execute(
    used,
    'sample-yuan',
    'pantry.set',
    { names: ['西红柿', '番茄'], present: true },
    env
  ).space
  assert.deepEqual(restored.pantry, [{ name: '番茄', present: true }])
  assert.deepEqual(restored.batches, space.batches)
  assert.deepEqual(restored.movements, space.movements)
})

test('pantry edits validate the whole batch and replay without undoing a later status', () => {
  const space = sampleSpace()
  const request = { names: ['豆腐', '鸡蛋'], present: true, requestId: 'pantry-edit-1' }
  const added = execute(space, actor, 'pantry.set', request, env)
  assert.throws(
    () => execute(added.space, actor, 'pantry.set', { ...request, present: false }, env),
    /已经变化/
  )
  assert.throws(() => execute(added.space, 'outsider', 'pantry.set', request, env), /尚未加入/)
  assert.throws(
    () => execute(added.space, actor, 'pantry.set', { names: ['番茄', ' '], present: true }, env),
    /食材名称/
  )
  const used = execute(
    added.space,
    'sample-yuan',
    'pantry.set',
    { names: ['鸡蛋'], present: false },
    env
  ).space
  assert.deepEqual(execute(used, actor, 'pantry.set', request, env).space.pantry, used.pantry)
})

test('meal completion is idempotent and does not change the pantry or old batch records', () => {
  let space = execute(
    sampleSpace(),
    actor,
    'pantry.set',
    { names: ['菠菜'], present: true },
    env
  ).space
  space = execute(space, actor, 'meal.open', { dishIds: ['bowl'] }, env).space
  const mealId = space.meals[0].id
  space = execute(space, actor, 'meal.confirm', { mealId, revision: 1 }, env).space
  const before = space
  assert.throws(
    () => execute(space, 'sample-yuan', 'meal.complete', { mealId, revision: 2 }, env),
    /发起人/
  )
  assert.throws(() => execute(space, actor, 'meal.complete', { mealId, revision: 1 }, env), /变化/)
  const data = { mealId, revision: 2, consumed: [{ name: '菠菜', qty: 100, unit: 'g' }] }
  const completed = execute(space, actor, 'meal.complete', data, env).space
  assert.equal(completed.meals[0].status, 'completed')
  assert.deepEqual(completed.pantry, before.pantry)
  assert.deepEqual(completed.batches, before.batches)
  assert.deepEqual(execute(completed, actor, 'meal.complete', data, env).space, completed)
})
