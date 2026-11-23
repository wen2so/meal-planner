import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sampleSpace } from './fixture.ts'
import { execute, selectedIds } from '../src/domain/index.ts'
const env = { now: 1792483200000, id: () => 'meal', random: () => 0.2 }
test('opening the same dinner converges on one meal and a newly invited member can choose', () => {
  const space = sampleSpace()
  const opened = execute(space, 'sample-me', 'meal.open', { name: '晚餐' }, env)
  const second = execute(opened.space, 'sample-yuan', 'meal.open', { name: '晚餐' }, env)
  assert.equal(second.result, opened.result)
  assert.equal(second.space.meals.length, 1)
  const mealId = String(opened.result)
  const late = { ...space.members[1], id: 'late', name: '家人' }
  second.space.members.push(late)
  const joined = execute(second.space, late.id, 'meal.join', { mealId }, env).space
  const selected = execute(
    joined,
    late.id,
    'meal.choose',
    { mealId, dishId: 'fish', selected: true },
    env
  ).space
  const both = execute(
    selected,
    'sample-me',
    'meal.choose',
    { mealId, dishId: 'fish', selected: true },
    env
  ).space
  const withdrawn = execute(
    both,
    late.id,
    'meal.choose',
    { mealId, dishId: 'fish', selected: false },
    env
  ).space
  assert.deepEqual(selectedIds(both.meals[0]), ['fish'])
  assert.deepEqual(selectedIds(withdrawn.meals[0]), ['fish'])
  assert.deepEqual(withdrawn.meals[0].selections[late.id], [])
})
test('members maintain independent selections; confirmation rejects stale votes and snapshots recipes', () => {
  let s = sampleSpace()
  s = execute(
    s,
    'sample-me',
    'meal.create',
    { name: '晚餐', date: '2026-10-20', diners: s.members.map((m) => m.id), servings: 3 },
    env
  ).space
  s = execute(
    s,
    'sample-yuan',
    'meal.choose',
    { mealId: 'meal', dishId: 'fish', selected: true },
    env
  ).space
  s = execute(
    s,
    'sample-me',
    'meal.choose',
    { mealId: 'meal', dishId: 'fish', selected: true },
    env
  ).space
  assert.deepEqual(s.meals[0].selections['sample-yuan'], ['fish'])
  assert.throws(
    () => execute(s, 'sample-me', 'meal.confirm', { mealId: 'meal', revision: 1 }, env),
    /其他成员/
  )
  const before = s.batches
  s = execute(
    s,
    'sample-me',
    'meal.confirm',
    { mealId: 'meal', revision: s.meals[0].revision },
    env
  ).space
  assert.equal(s.meals[0].dishes.length, 1)
  assert.deepEqual(s.batches, before)
  s.dishes[0].name = '后来改了菜名'
  assert.equal(s.meals[0].dishes[0].name, '香煎三文鱼拼盘')
  assert.throws(
    () =>
      execute(
        s,
        'sample-yuan',
        'meal.choose',
        { mealId: 'meal', dishId: 'soup', selected: true },
        env
      ),
    /锁定/
  )
})
test('batch selection adds several dishes for the current diner and rejects conflicts', () => {
  let s = sampleSpace()
  s = execute(
    s,
    'sample-me',
    'meal.create',
    { name: '晚餐', date: '2026-10-20', diners: s.members.map((m) => m.id), servings: 3 },
    env
  ).space
  s = execute(
    s,
    'sample-me',
    'meal.chooseMany',
    { mealId: 'meal', dishIds: ['fish', 'bowl'] },
    env
  ).space
  assert.deepEqual(s.meals[0].selections['sample-me'], ['fish', 'bowl'])
  assert.throws(
    () =>
      execute(
        s,
        'sample-me',
        'meal.chooseMany',
        { mealId: 'meal', dishIds: ['soup', 'missing'] },
        env
      ),
    /不存在/
  )
  s.members[1].allergies = ['鱼类']
  s = execute(s, 'sample-me', 'meal.chooseMany', { mealId: 'meal', dishIds: ['greens'] }, env).space
  assert.ok(s.meals[0].selections['sample-me'].includes('greens'))
  assert.throws(
    () => execute(s, 'sample-me', 'meal.chooseMany', { mealId: 'meal', dishIds: ['fish'] }, env),
    /禁忌冲突/
  )
})
test('hard allergy constraints apply to recommendation candidates and meal selection', () => {
  let s = sampleSpace()
  s.members[1].allergies = ['鱼类']
  assert.throws(
    () =>
      execute(
        s,
        'sample-me',
        'meal.create',
        {
          name: '晚餐',
          date: '2026-10-20',
          diners: s.members.map((m) => m.id),
          servings: 3,
          dishIds: ['fish'],
        },
        env
      ),
    /禁忌冲突/
  )
  s = execute(
    s,
    'sample-me',
    'meal.create',
    { name: '晚餐', date: '2026-10-20', diners: s.members.map((m) => m.id), servings: 3 },
    env
  ).space
  s = execute(
    s,
    'sample-yuan',
    'meal.choose',
    { mealId: 'meal', dishId: 'greens', selected: true },
    env
  ).space
  assert.deepEqual(s.meals[0].selections['sample-yuan'], ['greens'])
  assert.throws(
    () =>
      execute(
        s,
        'sample-me',
        'meal.create',
        { name: '错误', date: '2026-02-31', diners: ['sample-me'] },
        env
      ),
    /真实日期/
  )
})
