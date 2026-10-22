import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conflict, execute, normalizeIngredient } from '../src/domain/index.ts'
import { memberConstraints, splitFoodTags } from '../src/domain/foods.ts'
import { recommend } from '../src/domain/recommend.ts'
import { sampleSpace } from './fixture.ts'

test('allergy aliases, food aliases and explicit combinations share the same constraints', () => {
  const space = sampleSpace(),
    member = space.members[0],
    dish = space.dishes[0]
  member.preferences = []
  dish.verified = true
  dish.allergens = []
  for (const [allergy, ingredient] of [
    ['花生过敏', '花生'],
    ['坚果', '核桃'],
    ['乳制品', '牛乳'],
    ['鱼类', '三文鱼'],
  ]) {
    member.allergies = [allergy]
    dish.ingredients = [normalizeIngredient({ name: ingredient, qty: 1, unit: 'g' })]
    assert.match(conflict(dish, [member]), /与当餐禁忌冲突/)
  }
  member.allergies = []
  for (const [preference, ingredient] of [
    ['不吃西红柿', '番茄'],
    ['不吃葱姜蒜', '蒜'],
  ]) {
    member.preferences = [preference]
    dish.ingredients = [{ name: ingredient, qty: 1, unit: 'g' }]
    assert.match(conflict(dish, [member]), /与当餐禁忌冲突/)
  }
  member.preferences = ['不吃三文鱼']
  dish.ingredients = [{ name: '鳕鱼', qty: 1, unit: 'g' }]
  assert.equal(conflict(dish, [member]), '')
  member.preferences = ['不吃牛']
  dish.ingredients = [{ name: '牛油果', qty: 1, unit: '个' }]
  assert.match(conflict(dish, [member]), /待核对/)
  assert.doesNotMatch(conflict(dish, [member]), /冲突/)
})

test('unknown constraints and unknown ingredient relations require review; ordinary labels do not', () => {
  const space = sampleSpace(),
    member = space.members[0],
    dish = space.dishes[0]
  member.preferences = []
  member.allergies = ['未知过敏原']
  assert.equal(memberConstraints(member)[0].status, 'needs_review')
  assert.match(conflict(dish, [member]), /待核对/)
  member.allergies = ['花生']
  dish.ingredients = [{ name: '复合调料', qty: 1, unit: 'g' }]
  assert.match(conflict(dish, [member]), /待核对/)
  dish.allergenReview = ['复合调料']
  assert.equal(conflict(dish, [member]), '')
  dish.ingredients = [{ name: '番茄', qty: 1, unit: 'g' }]
  dish.tags = ['花生']
  dish.allergens = []
  assert.equal(conflict(dish, [member]), '')
  dish.verified = false
  assert.match(conflict(dish, [member]), /尚未人工核对/)
  dish.verified = true
  dish.ingredients = [{ name: '食用油', qty: 10, unit: 'g' }]
  dish.allergenReview = []
  assert.match(conflict(dish, [member]), /待核对/)
})

test('recommendation, draw, selection and confirmation enforce compound dislikes', () => {
  let space = sampleSpace(),
    n = 0
  const env = { now: Date.now(), id: () => 'food-' + ++n, random: () => 0 }
  const actor = space.members[0].id
  space.members[0].preferences = ['不吃葱姜蒜']
  space.dishes[0].ingredients = [{ name: '蒜', qty: 1, unit: 'g' }]
  const id = space.dishes[0].id
  assert.ok(
    !recommend(space, {
      diners: [actor],
      servings: 1,
      maxMinutes: 300,
      inventoryOnly: false,
      light: false,
      excludeRecent: false,
      now: env.now,
    }).some((r) => r.dish.id === id)
  )
  assert.throws(
    () =>
      execute(
        space,
        actor,
        'draw.create',
        { requestId: 'draw', diners: [actor], candidateIds: [id] },
        env
      ),
    /冲突/
  )
  space = execute(
    space,
    actor,
    'meal.create',
    { name: '测试', date: '2026-10-22', diners: [actor], servings: 1 },
    env
  ).space
  const meal = space.meals[0]
  assert.throws(
    () => execute(space, actor, 'meal.chooseMany', { mealId: meal.id, dishIds: [id] }, env),
    /冲突/
  )
  meal.selections[actor] = [id]
  assert.throws(
    () => execute(space, actor, 'meal.confirm', { mealId: meal.id, revision: meal.revision }, env),
    /冲突/
  )
})

test('tag paste trims, splits lines, removes empty values and deduplicates', () => {
  assert.deepEqual(splitFoodTags(' 花生、花生， 牛奶\n芝麻; 大豆 '), [
    '花生',
    '牛奶',
    '芝麻',
    '大豆',
  ])
})
