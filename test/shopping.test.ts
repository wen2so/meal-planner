import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seedSession } from '../src/services/local.ts'
import { execute, day } from '../src/domain/index.ts'
import { shortages } from '../src/domain/recommend.ts'
let seq = 0
const env = { now: Date.now(), id: () => 'purchase-' + ++seq, random: () => 0.5 }
test('purchase confirmation adds only actual purchases and recomputes remaining shortages', () => {
  let s = seedSession().spaces[0]
  s = execute(
    s,
    'local-me',
    'meal.create',
    { name: '晚餐', date: day(env.now), diners: ['local-me'], servings: 3, dishIds: ['fish'] },
    env
  ).space
  const missing = shortages(s, [s.dishes[0]], 3, env.now)
  assert.equal(missing.find((i) => i.name === '三文鱼')!.qty, 200)
  const data = {
    mealId: s.meals[0].id,
    requestId: 'buy-once',
    items: [{ name: '三文鱼', qty: 200, unit: 'g', place: '冷冻' }],
  }
  s = execute(s, 'local-me', 'purchase.confirm', data, env).space
  assert.ok(!shortages(s, [s.dishes[0]], 3, env.now).some((i) => i.name === '三文鱼'))
  const count = s.batches.length
  s = execute(s, 'local-me', 'purchase.confirm', data, env).space
  assert.equal(s.batches.length, count)
  assert.ok(shortages(s, [s.dishes[0]], 3, env.now).some((i) => i.name === '柠檬'))
})
