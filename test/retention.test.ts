import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sampleSpace } from './fixture.ts'
import { execute } from '../src/domain/index.ts'
import { mealReviewContext } from '../src/domain/meal-review.ts'
import { COMPACT_RETENTION, pruneSpace } from '../src/domain/retention.ts'

const env = { now: 1792483200000, id: () => 'id', random: () => 0.2 }

function fill(space: ReturnType<typeof sampleSpace>) {
  for (let i = 0; i < 40; i++) {
    space.receipts['sample-me:dish.create:' + i] = { fingerprint: '{}', result: i, createdAt: 1 }
    space.receipts['body:sample-me:dish.create:' + i] = '{}'
  }
  space.receipts['meal-review:keep'] = { status: 'done', createdAt: 1 }
  space.receipts['review-use:sample-me:2000-01-01'] = 3
  space.movements = Array.from({ length: 100 }, (_, i) => ({
    id: 'move-' + i,
    batchId: 'batch',
    name: '番茄',
    delta: 1,
    unit: 'g',
    reason: '盘点修正',
    actorId: 'sample-me',
    at: i,
  }))
  space.draws = Array.from({ length: 30 }, (_, i) => ({
    id: 'draw-' + i,
    candidateIds: ['fish'],
    weights: [1],
    dishId: 'fish',
    actorId: 'sample-me',
    at: i,
  }))
}

test('automatic retention keeps recent idempotency records and protects review state', () => {
  const space = sampleSpace()
  fill(space)
  pruneSpace(space, env.now)
  const creates = Object.keys(space.receipts).filter(
    (key) => key.includes('dish.create:') && !key.startsWith('body:')
  )
  assert.equal(creates.length, 40)
  assert.ok(space.receipts['meal-review:keep'])
  assert.equal(space.receipts['review-use:sample-me:2000-01-01'], undefined)
  assert.ok(space.movements.length <= 300)
  assert.ok(space.draws.length <= 100)
})

test('manual compaction is manager-only, keeps the latest records and drops orphan bodies', () => {
  const space = sampleSpace()
  fill(space)
  assert.throws(() => execute(space, 'sample-yuan', 'space.compact', {}, env), /创建者或管理员/)
  const out = execute(space, 'sample-me', 'space.compact', {}, env).space
  const creates = Object.keys(out.receipts).filter(
    (key) => key.includes('dish.create:') && !key.startsWith('body:')
  )
  assert.equal(creates.length, COMPACT_RETENTION.receipts)
  assert.equal(out.movements.length, 50)
  assert.equal(out.draws.length, 20)
  assert.ok(out.receipts['meal-review:keep'])
  for (const key of Object.keys(out.receipts)) {
    if (key.startsWith('body:')) assert.ok(out.receipts[key.slice(5)], key)
  }
})

test('only managers can delete cancelled meals; confirmed meals stay as history', () => {
  let space = sampleSpace()
  space = execute(
    space,
    'sample-me',
    'meal.create',
    { name: '晚餐', date: '2026-10-20', diners: ['sample-me'], dishIds: ['fish'] },
    env
  ).space
  assert.throws(
    () => execute(space, 'sample-me', 'meal.delete', { mealId: 'id' }, env),
    /只能删除已取消/
  )
  space = execute(space, 'sample-me', 'meal.cancel', { mealId: 'id' }, env).space
  assert.throws(
    () => execute(space, 'sample-yuan', 'meal.delete', { mealId: 'id' }, env),
    /发起人或管理员/
  )
  space = execute(space, 'sample-me', 'meal.delete', { mealId: 'id' }, env).space
  assert.equal(space.meals.length, 0)
})

test('history pruning is manager-only and keeps recent completed meals', () => {
  let space = sampleSpace()
  space = execute(
    space,
    'sample-me',
    'meal.create',
    { name: '晚餐', date: '2026-10-20', diners: ['sample-me'], dishIds: ['fish'] },
    env
  ).space
  space = execute(
    space,
    'sample-me',
    'meal.confirm',
    { mealId: 'id', revision: space.meals[0].revision },
    env
  ).space
  space = execute(
    space,
    'sample-me',
    'meal.complete',
    { mealId: 'id', revision: space.meals[0].revision, consumed: [] },
    env
  ).space
  assert.throws(
    () => execute(space, 'sample-yuan', 'meal.pruneHistory', { before: '2027-01-01' }, env),
    /创建者或管理员/
  )
  space = execute(space, 'sample-me', 'meal.pruneHistory', { before: '2027-01-01' }, env).space
  assert.equal(space.meals.length, 0)
})

test('removing a diner cleans cooking snapshots without cancelling the meal', () => {
  let space = sampleSpace()
  space = execute(
    space,
    'sample-me',
    'meal.create',
    {
      name: '晚餐',
      date: '2026-10-20',
      diners: ['sample-me', 'sample-yuan'],
      dishIds: ['fish'],
    },
    env
  ).space
  space = execute(
    space,
    'sample-me',
    'meal.confirm',
    { mealId: 'id', revision: space.meals[0].revision },
    env
  ).space
  space = execute(space, 'sample-me', 'member.remove', { id: 'sample-yuan' }, env).space
  assert.deepEqual(space.meals[0].diners, ['sample-me'])
  assert.equal(space.meals[0].status, 'cooking')
  const context = mealReviewContext(
    space,
    'sample-me',
    { mealId: 'id', revision: space.meals[0].revision },
    env.now
  )
  assert.equal(context.dinersCount, 1)
})
