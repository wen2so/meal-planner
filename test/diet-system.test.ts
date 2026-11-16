import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conflict, execute } from '../src/domain/index.ts'
import type { Meal } from '../src/domain/index.ts'
import { assistantContext } from '../src/domain/assistant.ts'
import { recommend } from '../src/domain/recommend.ts'
import { sampleSpace } from './fixture.ts'
import { reconcileDietSelection } from '../src/domain/diet.ts'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { parseAssistant } = require('../server/assistant-model.js')

let counter = 0
const env = { now: 1794460800000, id: () => 'new-' + ++counter, random: () => 0 }
const actor = 'sample-me'

test('an open recommendation draft follows option identities when renamed or deleted', () => {
  const previous = [
    { id: '1', kind: 'allergen' as const, name: '芒果', aliases: [] },
    { id: '2', kind: 'allergen' as const, name: '荔枝', aliases: [] },
  ]
  const current = [{ ...previous[0], name: '芒果类' }]
  assert.deepEqual(
    reconcileDietSelection(['芒果', '荔枝', '识别出的其他项目'], previous, current, 'allergen'),
    ['芒果类', '识别出的其他项目']
  )
})

test('custom food aliases apply to choices, recommendations and temporary AI conditions', () => {
  let space = sampleSpace()
  space.members[0].preferences = []
  const saved = execute(
    space,
    actor,
    'diet.save',
    {
      kind: 'avoid',
      name: '鱼排',
      aliases: ['三文鱼'],
      revision: space.revision,
    },
    env
  )
  space = saved.space
  space.members[0].avoids = ['鱼排']
  assert.match(conflict(space.dishes[0], [space.members[0]], space.dietOptions), /鱼排/)
  const context = assistantContext(
    space,
    actor,
    { kind: 'meal.plan', diners: [actor], servings: 1 },
    env.now
  )
  assert.ok(!context.candidates.some((dish) => dish.id === 'fish'))
  space.members[0].avoids = []
  const temporary = assistantContext(
    space,
    actor,
    {
      kind: 'meal.plan',
      diners: [actor],
      servings: 1,
      avoids: ['鱼排'],
      allergies: ['乳制品'],
    },
    env.now
  )
  assert.ok(!temporary.candidates.some((dish) => dish.id === 'fish' || dish.id === 'soup'))
  assert.deepEqual(space.members[0].avoids, [])
  const rows = recommend(space, {
    diners: [actor],
    servings: 1,
    maxMinutes: 120,
    inventoryOnly: false,
    light: false,
    excludeRecent: false,
    now: env.now,
    avoids: ['鱼排'],
    allergies: ['乳制品'],
  })
  assert.ok(rows.every((row) => row.dish.id !== 'fish' && row.dish.id !== 'soup'))
  assert.ok(rows.reduce((sum, row) => sum + row.dish.minutes, 0) <= 120)
  const modelResult = parseAssistant(
    {
      dishes: [
        { id: 'bowl', reason: '清淡' },
        { recipe: { ...space.dishes[0], name: '煎鱼排' }, reason: '推荐' },
      ],
    },
    temporary
  )
  assert.deepEqual(
    modelResult.dishes.map((dish: { id: string }) => dish.id),
    ['bowl']
  )
})

test('custom allergen aliases match ingredients and declared allergens', () => {
  let space = sampleSpace()
  space = execute(
    space,
    actor,
    'diet.save',
    {
      kind: 'allergen',
      name: '芒果',
      aliases: ['芒果干'],
      revision: space.revision,
    },
    env
  ).space
  const person = { ...space.members[0], preferences: [], allergies: ['芒果'], avoids: [] }
  const dish = {
    ...space.dishes[0],
    ingredients: [{ name: '芒果干', qty: 1, unit: 'g' }],
    allergens: [],
  }
  assert.match(conflict(dish, [person], space.dietOptions), /芒果/)
  assert.match(
    conflict({ ...dish, ingredients: [], allergens: ['芒果干'] }, [person], space.dietOptions),
    /芒果/
  )
})

test('existing spaces without a saved option library still use the default food aliases', () => {
  const space = sampleSpace()
  delete space.dietOptions
  const dish = {
    ...space.dishes[0],
    ingredients: [{ name: '大葱', qty: 1, unit: '个' }],
    allergens: [],
  }
  space.members[0].preferences = []
  space.members[0].allergies = []
  space.members[0].avoids = ['葱']
  assert.match(conflict(dish, [space.members[0]], space.dietOptions), /葱/)
  const context = assistantContext(
    space,
    actor,
    { kind: 'meal.plan', diners: [actor], servings: 1 },
    env.now
  )
  assert.ok(
    context.dietMappings.some((option) => option.name === '葱' && option.aliases.includes('大葱'))
  )
})

test('AI plan replaces explicitly adjusted meal-only conditions and inherits omitted conditions', () => {
  let space = sampleSpace()
  space.members[0].preferences = []
  space = execute(
    space,
    actor,
    'meal.create',
    {
      name: '晚餐',
      date: '2026-11-12',
      diners: [actor],
      dishIds: [],
      allergies: ['鱼类'],
      avoids: ['香菜'],
    },
    env
  ).space
  const meal = space.meals[0]
  const base = { kind: 'meal.plan' as const, mealId: meal.id }
  assert.deepEqual(assistantContext(space, actor, base, env.now).temporaryAllergies, ['鱼类'])
  const adjusted = assistantContext(space, actor, { ...base, allergies: [], avoids: [] }, env.now)
  assert.deepEqual(adjusted.temporaryAllergies, [])
  assert.deepEqual(adjusted.temporaryAvoids, [])
  assert.ok(adjusted.candidates.some((dish) => dish.id === 'fish'))
  space = execute(
    space,
    actor,
    'meal.applyPlan',
    {
      mealId: meal.id,
      revision: meal.revision,
      dishIds: ['fish'],
      allergies: [],
      avoids: [],
      recipes: [],
    },
    env
  ).space
  assert.deepEqual(space.meals[0].allergies, [])
  assert.deepEqual(space.meals[0].avoids, [])
})

test('diet option rename and deletion update active references but preserve historical snapshots', () => {
  let space = sampleSpace()
  space.members[0].preferences = []
  let out = execute(
    space,
    actor,
    'diet.save',
    { kind: 'allergen', name: '芒果', aliases: ['芒果干'], revision: space.revision },
    env
  )
  space = out.space
  const id = String(out.result)
  space.members[0].allergies = ['芒果']
  space.dishes[0].allergens = ['芒果']
  const snapshot = structuredClone(space.dishes[0])
  const history: Meal = {
    id: 'history',
    name: '晚餐',
    date: '2026-11-01',
    diners: [actor],
    creatorId: actor,
    servings: 1,
    status: 'completed',
    selections: {},
    dishes: [snapshot],
    revision: 1,
  }
  const active: Meal = {
    id: 'active',
    name: '晚餐',
    date: '2026-11-12',
    diners: [actor],
    creatorId: actor,
    servings: 1,
    status: 'collecting',
    selections: {},
    dishes: [],
    allergies: ['芒果'],
    candidates: [structuredClone(snapshot)],
    revision: 1,
  }
  space.meals = [active, history]
  assert.throws(() => execute(space, 'sample-yuan', 'diet.delete', { id }, env), /管理员/)
  assert.throws(
    () =>
      execute(
        space,
        actor,
        'diet.save',
        { id, kind: 'allergen', name: '芒果类', aliases: [], revision: 0 },
        env
      ),
    /变化/
  )
  out = execute(
    space,
    actor,
    'diet.save',
    { id, kind: 'allergen', name: '芒果类', aliases: ['芒果'], revision: space.revision },
    env
  )
  space = out.space
  assert.deepEqual(space.members[0].allergies, ['芒果类'])
  assert.deepEqual(space.dishes[0].allergens, ['芒果类'])
  assert.deepEqual(space.meals[0].allergies, ['芒果类'])
  assert.deepEqual(space.meals[1].dishes[0].allergens, ['芒果'])
  space = execute(space, actor, 'diet.delete', { id, revision: space.revision }, env).space
  assert.deepEqual(space.members[0].allergies, [])
  assert.deepEqual(space.dishes[0].allergens, [])
  assert.deepEqual(space.meals[0].allergies, [])
  assert.deepEqual(space.meals[0].candidates![0].allergens, [])
  assert.deepEqual(space.meals[1].dishes[0].allergens, ['芒果'])
})

test('deleting a recipe or tag clears live references without changing saved meal snapshots', () => {
  let space = sampleSpace()
  space.members[0].preferences = []
  space = execute(
    space,
    actor,
    'meal.create',
    { name: '晚餐', date: '2026-11-12', diners: [actor], dishIds: ['fish'] },
    env
  ).space
  const current = space.meals[0]
  space.meals.push({
    ...structuredClone(current),
    id: 'history',
    status: 'completed',
    dishes: [structuredClone(space.dishes[0])],
  })
  const originalTags = [...space.meals[1].dishes[0].tags]
  const removedTag = space.dishes[0].tags[0]
  space = execute(
    space,
    actor,
    'tag.delete',
    { name: removedTag, revision: space.revision },
    env
  ).space
  assert.ok(space.dishes.every((dish) => !dish.tags.includes(removedTag)))
  assert.deepEqual(space.meals[1].dishes[0].tags, originalTags)
  const revision = space.dishes[0].revision
  space = execute(space, actor, 'dish.delete', { id: 'fish', revision }, env).space
  assert.ok(!space.dishes.some((dish) => dish.id === 'fish'))
  assert.ok(Object.values(space.wishes).every((ids) => !ids.includes('fish')))
  assert.deepEqual(space.meals[0].selections[actor], [])
  assert.equal(space.meals[1].dishes[0].name, '香煎三文鱼拼盘')
})

test('stock deletion is version checked and idempotent; history deletion never adjusts stock', () => {
  let space = sampleSpace()
  const batch = space.batches[0]
  const payload = {
    id: batch.id,
    expectedQty: batch.qty,
    inventoryRevision: 0,
    requestId: 'delete-stock',
  }
  assert.throws(
    () => execute(space, actor, 'stock.delete', { ...payload, expectedQty: batch.qty + 1 }, env),
    /变化/
  )
  const deleted = execute(space, actor, 'stock.delete', payload, env)
  assert.ok(!deleted.space.batches.some((item) => item.id === batch.id))
  assert.equal(deleted.space.movements[0].delta, -batch.qty)
  assert.deepEqual(
    execute(deleted.space, actor, 'stock.delete', payload, env).space.batches,
    deleted.space.batches
  )
  space = deleted.space
  space = execute(
    space,
    actor,
    'meal.create',
    { name: '晚餐', date: '2026-11-12', diners: [actor], dishIds: ['bowl'] },
    env
  ).space
  const meal = space.meals[0]
  space = execute(
    space,
    actor,
    'meal.confirm',
    { mealId: meal.id, revision: meal.revision },
    env
  ).space
  space = execute(
    space,
    actor,
    'meal.complete',
    { mealId: meal.id, revision: space.meals[0].revision, consumed: [] },
    env
  ).space
  const inventory = structuredClone(space.batches)
  assert.throws(
    () => execute(space, 'sample-yuan', 'meal.deleteHistory', { revision: space.revision }, env),
    /管理员/
  )
  assert.throws(
    () => execute(space, actor, 'meal.deleteHistory', { revision: space.revision - 1 }, env),
    /变化/
  )
  space = execute(space, actor, 'meal.deleteHistory', { revision: space.revision }, env).space
  assert.deepEqual(space.batches, inventory)
  assert.equal(space.meals.length, 0)
})
