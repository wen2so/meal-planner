import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recommend, shortages } from '../src/domain/recommend.ts'
import { foodName } from '../src/domain/foods.ts'
import { sampleSpace } from './fixture.ts'
const options = {
  diners: ['sample-me', 'sample-yuan', 'sample-mom'],
  servings: 3,
  maxMinutes: 35,
  inventoryOnly: false,
  light: true,
  excludeRecent: false,
  now: 1792483200000,
}
test('recommendations enforce every diner allergy without a manual review gate', () => {
  const s = sampleSpace()
  s.members[1].allergies = ['鱼类']
  const rows = recommend(s, options)
  assert.ok(rows.length > 0)
  assert.ok(rows.every((r) => r.dish.id !== 'fish'))
  assert.ok(
    recommend(s, { ...options, excludeIds: ['fish', 'bowl', 'soup'] }).some(
      (r) => r.dish.id === 'greens'
    )
  )
  assert.ok(rows.every((r) => r.reasons.length))
  s.batches = []
  assert.equal(recommend(s, { ...options, inventoryOnly: true }).length, 0)
})
test('requirements combine duplicate ingredients and ignore expired batches', () => {
  const s = sampleSpace()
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
test('pantry-only homes use recorded ingredients for shortages and inventory filter', () => {
  const s = sampleSpace()
  s.batches = []
  const dish = s.dishes[0]
  const onlyIngredient = foodName(dish.ingredients[0].name)
  s.pantry = [{ name: onlyIngredient, present: true }]
  assert.ok(!shortages(s, [dish], 1, options.now).some((i) => i.name === onlyIngredient))
  s.pantry = []
  assert.ok(shortages(s, [dish], 1, options.now).some((i) => i.name === onlyIngredient))
})

test('excluded dishes are not offered again in the next recommendation', () => {
  const s = sampleSpace(),
    first = recommend(s, options)
  assert.ok(first.length > 0)
  const excluded = first.map((r) => r.dish.id),
    next = recommend(s, { ...options, excludeIds: excluded })
  assert.ok(next.every((r) => !excluded.includes(r.dish.id)))
})
test('explicit dislikes are hard constraints even without an allergy setting', () => {
  const s = sampleSpace()
  s.dishes[0].ingredients.push({ name: '香菜', qty: 5, unit: 'g' })
  assert.ok(!recommend(s, options).some((r) => r.dish.id === 'fish'))
})
