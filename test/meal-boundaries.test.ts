import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execute, recipe } from '../src/domain/index.ts'
import { recommend, shortages, requirements } from '../src/domain/recommend.ts'
import { sampleSpace } from './fixture.ts'
let n = 0
const env = () => ({ now: Date.now(), id: () => 'boundary-' + ++n, random: () => 0 })

test('inventory-only combinations reserve shared ingredients across the full meal', () => {
  const s = sampleSpace(),
    base = s.dishes[0]
  s.members[0].preferences = []
  s.dishes = ['one', 'two'].map((id) => ({
    ...base,
    id,
    category: '主菜',
    servings: 2,
    ingredients: [{ name: '番茄', qty: 200, unit: 'g' }],
    verified: true,
  }))
  s.batches = [
    { id: 'stock', name: '番茄', qty: 250, unit: 'g', place: '常温', expiresOn: '', createdAt: 0 },
  ]
  const options = {
    diners: [s.members[0].id],
    servings: 2,
    maxMinutes: 300,
    inventoryOnly: true,
    light: false,
    excludeRecent: false,
    now: Date.now(),
  }
  const result = recommend(s, options)
  assert.equal(result.length, 1)
  assert.equal(
    shortages(
      s,
      result.map((r) => r.dish),
      2,
      options.now
    ).length,
    0
  )
  assert.equal(recommend(s, { ...options, existingDishIds: ['one'] }).length, 0)
  assert.equal(requirements([s.dishes[0]], 4)[0].qty, 400)
})

test('batch choice and confirmation both enforce the union of all diners choices', () => {
  let s = sampleSpace()
  const actor = s.members[0].id,
    other = s.members[1].id
  s.members[0].preferences = []
  s.dishes = Array.from({ length: 21 }, (_, i) => ({ ...s.dishes[0], id: 'dish-' + i }))
  s = execute(
    s,
    actor,
    'meal.create',
    {
      name: '一餐',
      date: '2026-10-22',
      diners: [actor, other],
      dishIds: s.dishes.slice(0, 20).map((d) => d.id),
    },
    env()
  ).space
  const meal = s.meals[0]
  assert.throws(
    () => execute(s, other, 'meal.chooseMany', { mealId: meal.id, dishIds: ['dish-20'] }, env()),
    /最多 20/
  )
  meal.selections[other] = ['dish-20']
  assert.throws(
    () => execute(s, actor, 'meal.confirm', { mealId: meal.id, revision: meal.revision }, env()),
    /最多 20/
  )
})

test('removing a diner updates open selections and revision without rewriting meal history', () => {
  let s = sampleSpace()
  const actor = s.members[0].id,
    other = s.members[1].id
  s = execute(
    s,
    actor,
    'meal.create',
    { name: '一餐', date: '2026-10-22', diners: [actor, other], dishIds: [s.dishes[1].id] },
    env()
  ).space
  const revision = s.meals[0].revision
  s.meals[0].selections[other] = [s.dishes[2].id]
  s = execute(s, actor, 'member.remove', { id: other }, env()).space
  assert.deepEqual(s.meals[0].diners, [actor])
  assert.equal(s.meals[0].selections[other], undefined)
  assert.equal(s.meals[0].revision, revision + 1)
  assert.throws(
    () => execute(s, actor, 'meal.confirm', { mealId: s.meals[0].id, revision }, env()),
    /刷新/
  )
  assert.equal(
    execute(
      s,
      actor,
      'meal.confirm',
      { mealId: s.meals[0].id, revision: s.meals[0].revision },
      env()
    ).space.meals[0].status,
    'cooking'
  )
})

test('recipe limits match the form while long steps keep their content', () => {
  const s = sampleSpace(),
    d = s.dishes[0]
  assert.throws(() => recipe({ ...d, minutes: 301 }, {}, 'actor', env()), /300/)
  assert.throws(() => recipe({ ...d, servings: 21 }, {}, 'actor', env()), /20/)
  const step = '煮'.repeat(120)
  assert.equal(recipe({ ...d, steps: [step] }, {}, 'actor', env()).steps[0], step)
})

test('archival can be restored and empty meal feedback is not treated as a preference', () => {
  let s = sampleSpace()
  const actor = s.members[0].id,
    d = s.dishes[1]
  s = execute(
    s,
    actor,
    'meal.create',
    { name: '晚餐', date: '2026-10-22', diners: [actor], dishIds: [d.id] },
    env()
  ).space
  s = execute(
    s,
    actor,
    'meal.confirm',
    { mealId: s.meals[0].id, revision: s.meals[0].revision },
    env()
  ).space
  s = execute(s, actor, 'dish.archive', { id: d.id, revision: d.revision }, env()).space
  const archived = s.dishes.find((x) => x.id === d.id)!
  s = execute(s, actor, 'dish.restore', { id: d.id, revision: archived.revision }, env()).space
  assert.equal(s.dishes.find((x) => x.id === d.id)!.archived, false)
  assert.equal(s.meals[0].dishes[0].archived, undefined)
  s = execute(
    s,
    actor,
    'meal.complete',
    { mealId: s.meals[0].id, revision: s.meals[0].revision, consumed: [], feedback: '' },
    env()
  ).space
  assert.equal(s.meals[0].feedback, '')
  assert.equal(s.meals[0].feedbackExplicit, false)
})

test('meal setup changes require a manager and current revision and clear removed diner choices', () => {
  let s = sampleSpace()
  const actor = s.members[0].id,
    other = s.members[1].id
  s = execute(
    s,
    actor,
    'meal.create',
    { name: '晚餐', date: '2026-10-22', diners: [actor, other], dishIds: [s.dishes[1].id] },
    env()
  ).space
  const meal = s.meals[0]
  meal.selections[other] = [s.dishes[2].id]
  const input = {
    mealId: meal.id,
    revision: meal.revision,
    name: meal.name,
    date: meal.date,
    diners: [actor],
    servings: 4,
  }
  assert.throws(() => execute(s, other, 'meal.update', input, env()), /发起人或管理员/)
  s = execute(s, actor, 'meal.update', input, env()).space
  assert.equal(s.meals[0].servings, 4)
  assert.deepEqual(s.meals[0].diners, [actor])
  assert.equal(s.meals[0].selections[other], undefined)
  assert.throws(() => execute(s, actor, 'meal.update', input, env()), /餐次已变化/)
})
