import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execute } from '../src/domain/index.ts'
import { sampleSpace } from './fixture.ts'
test('creation reuses matching request IDs and rejects changed command bodies', () => {
  let s = sampleSpace(),
    n = 0
  const actor = s.members[0].id,
    env = { now: Date.now(), id: () => 'once-' + ++n, random: () => 0 }
  const data = { name: '晚餐', date: '2026-10-22', diners: [actor], servings: 2, requestId: 'once' }
  const first = execute(s, actor, 'meal.create', data, env)
  s = first.space
  const second = execute(s, actor, 'meal.create', { ...data }, env)
  assert.equal(second.result, first.result)
  assert.equal(second.space.meals.length, 1)
  assert.throws(
    () => execute(s, actor, 'meal.create', { ...data, servings: 3 }, env),
    /内容已经变化/
  )
  const dishData = { ...s.dishes[0], requestId: 'recipe-once' }
  const d1 = execute(s, actor, 'dish.create', dishData, env)
  const d2 = execute(d1.space, actor, 'dish.create', dishData, env)
  assert.equal(d2.result, d1.result)
  assert.equal(d2.space.dishes.length, d1.space.dishes.length)
})
test('explicit wish state is stable when the successful response is retried', () => {
  const s = sampleSpace(),
    actor = s.members[0].id,
    data = { id: s.dishes[0].id, selected: true }
  const env = { now: 1, id: () => 'id', random: () => 0 }
  const once = execute(s, actor, 'wish.set', data, env)
  const twice = execute(once.space, actor, 'wish.set', data, env)
  assert.equal(twice.space.wishes[actor].filter((id) => id === data.id).length, 1)
})
