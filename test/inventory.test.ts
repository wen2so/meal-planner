import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sampleSpace } from './fixture.ts'
import { execute, copy, day } from '../src/domain/index.ts'
let id = 0
const env = { now: Date.now(), id: () => 'b' + ++id, random: () => 0.2 }
test('batch additions normalize units; operation receipts prevent duplicate stock mutations', () => {
  let s = sampleSpace(),
    data = {
      requestId: 'add1',
      name: '西红柿',
      qty: 0.5,
      unit: 'kg',
      place: '冷藏',
      expiresOn: '2030-01-01',
    }
  const first = execute(s, 'sample-me', 'stock.add', data, env)
  s = first.space
  assert.equal(s.batches.at(-1)!.qty, 500)
  assert.equal(s.batches.at(-1)!.name, '番茄')
  const retry = execute(s, 'sample-me', 'stock.add', data, env).space
  assert.equal(retry.batches.length, s.batches.length)
  assert.equal(retry.movements.length, 1)
  assert.throws(
    () =>
      execute(
        s,
        'sample-me',
        'stock.adjust',
        { id: s.batches.at(-1)!.id, qty: 20, expectedQty: 1, requestId: 'bad' },
        env
      ),
    /刚有变动/
  )
})
test('completion is atomic, uses earliest expiry and never deducts twice', () => {
  let s = sampleSpace()
  s = execute(
    s,
    'sample-me',
    'meal.create',
    {
      name: '晚餐',
      date: day(env.now),
      diners: s.members.map((m) => m.id),
      servings: 2,
      dishIds: ['fish'],
    },
    env
  ).space
  const mealId = s.meals[0].id
  s = execute(s, 'sample-me', 'meal.confirm', { mealId, revision: 1 }, env).space
  s.batches = [
    {
      id: 'early',
      name: '南瓜',
      qty: 100,
      unit: 'g',
      place: '冷藏',
      expiresOn: day(env.now + 86400000),
      createdAt: 1,
    },
    {
      id: 'later',
      name: '南瓜',
      qty: 200,
      unit: 'g',
      place: '冷藏',
      expiresOn: day(env.now + 864000000),
      createdAt: 2,
    },
  ]
  const before = copy(s)
  assert.throws(
    () =>
      execute(
        s,
        'sample-me',
        'meal.complete',
        {
          mealId,
          revision: 2,
          consumed: [
            { name: '南瓜', qty: 150, unit: 'g' },
            { name: '鸡蛋', qty: 1, unit: '个' },
          ],
        },
        env
      ),
    /库存不足/
  )
  assert.deepEqual(s, before)
  const data = {
    mealId,
    revision: 2,
    consumed: [{ name: '南瓜', qty: 150, unit: 'g' }],
    feedback: '很喜欢',
  }
  s = execute(s, 'sample-me', 'meal.complete', data, env).space
  assert.equal(s.batches[0].qty, 0)
  assert.equal(s.batches[1].qty, 150)
  assert.equal(s.meals[0].status, 'completed')
  const retry = execute(s, 'sample-me', 'meal.complete', data, env).space
  assert.equal(retry.batches[1].qty, 150)
  assert.equal(retry.movements.length, 2)
})
