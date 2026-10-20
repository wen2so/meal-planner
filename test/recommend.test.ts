import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recommend, shortages } from '../src/domain/recommend.ts'
import { seedSession } from '../src/services/local.ts'
const options = {
  diners: ['local-me', 'local-yuan', 'local-mom'],
  servings: 3,
  maxMinutes: 35,
  inventoryOnly: false,
  light: true,
  excludeRecent: false,
  now: 1792483200000,
}
test('recommendations enforce every diner allergy and exclude unverified recipes', () => {
  const s = seedSession().spaces[0]
  s.members[1].allergies = ['鱼类']
  const rows = recommend(s, options)
  assert.ok(rows.length > 0)
  assert.ok(rows.every((r) => r.dish.id !== 'fish' && r.dish.id !== 'greens'))
  assert.ok(rows.every((r) => r.reasons.length))
  s.batches = []
  assert.equal(recommend(s, { ...options, inventoryOnly: true }).length, 0)
})
test('requirements combine duplicate ingredients and ignore expired batches', () => {
  const s = seedSession().spaces[0]
  s.batches = [
    {
      id: 'b',
      name: '菠菜',
      qty: 100,
      unit: 'g',
      place: '冷藏',
      expiresOn: '2020-01-01',
      createdAt: 1,
    },
  ]
  const missing = shortages(s, [s.dishes[0], s.dishes[1]], 3, options.now)
  assert.equal(missing.find((i) => i.name === '菠菜')?.qty, 300)
  s.batches[0].expiresOn = '2030-01-01'
  assert.equal(
    shortages(s, [s.dishes[0], s.dishes[1]], 3, options.now).find((i) => i.name === '菠菜')?.qty,
    200
  )
})
test('explicit dislikes are hard constraints even without an allergy setting', () => {
  const s = seedSession().spaces[0]
  s.dishes[0].ingredients.push({ name: '香菜', qty: 5, unit: 'g' })
  assert.ok(!recommend(s, options).some((r) => r.dish.id === 'fish'))
})
