import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execute, mealDishes, selectedIds } from '../src/domain/index.ts'
import { mealReviewContext } from '../src/domain/meal-review.ts'
import { sampleSpace } from './fixture.ts'
import { intentAvoids } from '../src/domain/assistant.ts'
let n = 0
const env = () => ({ now: Date.now(), id: () => 'candidate-' + ++n, random: () => 0 })
test('temporary dietary requirements apply to selection and confirmation without changing profiles', () => {
  let { s, actor } = setup()
  s.dishes[0].ingredients = [{ name: '香菜', qty: 10, unit: 'g' }]
  s.meals[0].avoids = intentAvoids('今晚不吃香菜，来两道菜')
  assert.deepEqual(s.meals[0].avoids, ['香菜'])
  assert.deepEqual(intentAvoids('不要香菜，不加葱，来道汤'), ['香菜', '葱'])
  assert.throws(
    () =>
      execute(
        s,
        actor,
        'meal.choose',
        { mealId: s.meals[0].id, dishId: s.dishes[0].id, selected: true },
        env()
      ),
    /禁忌/
  )
  assert.throws(
    () =>
      execute(
        s,
        actor,
        'meal.confirm',
        { mealId: s.meals[0].id, revision: s.meals[0].revision },
        env()
      ),
    /禁忌/
  )
  assert.equal(s.members[0].avoids, undefined)
  const meal = s.meals[0]
  s = execute(
    s,
    actor,
    'meal.update',
    {
      mealId: meal.id,
      revision: meal.revision,
      name: meal.name,
      date: meal.date,
      diners: meal.diners,
      servings: meal.servings,
      avoids: [],
    },
    env()
  ).space
  assert.deepEqual(s.meals[0].avoids, [])
  assert.equal(
    execute(s, actor, 'meal.confirm', { mealId: meal.id, revision: s.meals[0].revision }, env())
      .space.meals[0].status,
    'cooking'
  )
})
function setup() {
  let s = sampleSpace()
  s.members.forEach((member) => {
    member.preferences = []
    member.allergies = []
  })
  const actor = s.members[0].id,
    other = s.members[1].id
  s = execute(
    s,
    actor,
    'meal.create',
    { name: '晚餐', date: '2026-10-23', diners: [actor, other], dishIds: [s.dishes[0].id] },
    env()
  ).space
  return { s, actor, other }
}

test('repeating a historical menu checks current people, preserves snapshots and never collects automatically', () => {
  let { s, actor } = setup()
  const original = s.meals[0]
  s = execute(
    s,
    actor,
    'meal.confirm',
    { mealId: original.id, revision: original.revision },
    env()
  ).space
  s = execute(
    s,
    actor,
    'meal.complete',
    { mealId: original.id, revision: s.meals[0].revision, consumed: [] },
    env()
  ).space
  const history = structuredClone(s.meals[0]),
    count = s.dishes.length
  const data = {
    sourceMealId: history.id,
    sourceRevision: history.revision,
    name: '午餐',
    date: '2026-10-24',
    diners: [actor],
    servings: 1,
    dishIds: history.dishes.map((d) => d.id),
    requestId: 'repeat-one',
  }
  const out = execute(s, actor, 'meal.repeat', data, env())
  assert.equal(out.space.meals.length, 2)
  assert.equal(out.space.dishes.length, count)
  assert.equal(mealDishes(out.space, out.space.meals[0])[0].name, history.dishes[0].name)
  assert.deepEqual(out.space.meals[1], history)
  assert.equal(execute(out.space, actor, 'meal.repeat', data, env()).space.meals.length, 2)
  s.members[0].avoids = [history.dishes[0].ingredients[0].name]
  assert.throws(() => execute(s, actor, 'meal.repeat', data, env()), /禁忌/)
  assert.deepEqual(s.meals[0], history)
  const legacy = structuredClone(s)
  legacy.members[0].avoids = []
  legacy.members[0].allergies = ['花生']
  legacy.meals[0].dishes[0].ingredients = [{ name: '神秘酱', qty: 1, unit: 'g' }]
  legacy.meals[0].dishes[0].verified = true
  legacy.meals[0].dishes[0].allergenReview = []
  assert.equal(execute(legacy, actor, 'meal.repeat', data, env()).space.meals.length, 2)
  const collected = execute(
    legacy,
    actor,
    'dish.collect',
    { mealId: history.id, dishId: history.dishes[0].id },
    env()
  )
  assert.deepEqual(collected.space.dishes.at(-1)!.allergenReview, [])
})
test('replacing my choices preserves other diners and a final menu can be a subset', () => {
  let { s, actor, other } = setup()
  const id = s.meals[0].id
  s = execute(
    s,
    other,
    'meal.chooseMany',
    { mealId: id, dishIds: [s.dishes[0].id, s.dishes[1].id] },
    env()
  ).space
  s.dishes[0].archived = true
  s = execute(
    s,
    actor,
    'meal.choose',
    { mealId: id, dishId: s.dishes[0].id, selected: false },
    env()
  ).space
  assert.deepEqual(s.meals[0].selections[other], [s.dishes[0].id, s.dishes[1].id])
  const revision = s.meals[0].revision
  s = execute(s, actor, 'meal.selection.set', { mealId: id, revision, dishIds: [] }, env()).space
  assert.deepEqual(s.meals[0].selections[other], [s.dishes[0].id, s.dishes[1].id])
  assert.equal(selectedIds(s.meals[0]).length, 2)
  assert.equal(mealDishes(s, s.meals[0]).length, 1)
  assert.throws(
    () => execute(s, actor, 'meal.selection.set', { mealId: id, revision, dishIds: [] }, env()),
    /最新菜单/
  )
  s = execute(
    s,
    actor,
    'meal.confirm',
    { mealId: id, revision: s.meals[0].revision, dishIds: [s.dishes[1].id] },
    env()
  ).space
  assert.equal(s.meals[0].dishes.length, 1)
  assert.equal(s.meals[0].selections[other].length, 2)
})
test('AI recipes stay inside the meal, snapshot at confirmation, and collect idempotently', () => {
  let { s, actor } = setup()
  const originalCount = s.dishes.length,
    id = s.meals[0].id
  const raw = { ...s.dishes[0], id: 'proposal-1', name: '新菜', verified: true }
  const data = {
    mealId: id,
    revision: s.meals[0].revision,
    recipes: [raw],
    dishIds: ['proposal-1'],
    requestId: 'plan-1',
  }
  const out = execute(s, actor, 'meal.applyPlan', data, env())
  s = out.space
  assert.equal(s.dishes.length, originalCount)
  assert.equal(s.meals[0].candidates![0].verified, false)
  assert.equal(mealReviewContext(s, actor, { mealId: id }, Date.now()).dishes[0].name, '新菜')
  assert.deepEqual(execute(s, actor, 'meal.applyPlan', data, env()).space, s)
  s = execute(s, actor, 'meal.confirm', { mealId: id, revision: s.meals[0].revision }, env()).space
  const draftId = s.meals[0].dishes[0].id
  const saved = execute(s, actor, 'dish.collect', { mealId: id, dishId: draftId }, env())
  s = saved.space
  assert.equal(s.dishes.length, originalCount + 1)
  assert.equal(
    execute(s, actor, 'dish.collect', { mealId: id, dishId: draftId }, env()).space.dishes.length,
    originalCount + 1
  )
  s.dishes.at(-1)!.name = '收藏后改名'
  assert.equal(s.meals[0].dishes[0].name, '新菜')
})
test('generated recipes cannot bypass dietary restrictions and application is atomic', () => {
  const { s, actor } = setup()
  s.members[0].avoids = ['香菜']
  const before = JSON.stringify(s)
  assert.throws(
    () =>
      execute(
        s,
        actor,
        'meal.applyPlan',
        {
          mealId: s.meals[0].id,
          revision: s.meals[0].revision,
          recipes: [
            {
              ...s.dishes[0],
              id: 'unreviewed',
              ingredients: [{ name: '香菜', qty: 1, unit: 'g' }],
            },
          ],
          dishIds: ['unreviewed'],
        },
        env()
      ),
    /禁忌冲突/
  )
  assert.equal(JSON.stringify(s), before)
})
test('batch inbound validates all rows, tracks inventory versions, and reuses matching requests', () => {
  const { s, actor } = setup()
  const data = {
    requestId: 'inbound-1',
    inventoryRevision: 0,
    items: [
      { name: '番茄', qty: 500, unit: 'g', place: '常温' },
      { name: '鸡蛋', qty: 6, unit: '个', place: '冷藏' },
    ],
  }
  const out = execute(s, actor, 'stock.addMany', data, env())
  assert.equal(out.space.batches.length, s.batches.length + 2)
  assert.equal(out.space.inventoryRevision, 1)
  const replay = execute(out.space, actor, 'stock.addMany', data, env()).space
  assert.deepEqual(replay.batches, out.space.batches)
  assert.deepEqual(replay.movements, out.space.movements)
  assert.equal(replay.inventoryRevision, 1)
  assert.throws(
    () => execute(out.space, actor, 'stock.addMany', { ...data, requestId: 'stale' }, env()),
    /库存刚有变化/
  )
  assert.throws(
    () =>
      execute(
        s,
        actor,
        'stock.addMany',
        { ...data, items: [...data.items, { name: '盐', qty: 0, unit: 'g', place: '常温' }] },
        env()
      ),
    /正数/
  )
  assert.equal(s.batches.length, 8)
})
