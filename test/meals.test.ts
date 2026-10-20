import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seedSession } from '../src/services/local.ts'
import { execute } from '../src/domain/index.ts'
const env = { now: 1792483200000, id: () => 'meal', random: () => 0.2 }
test('members maintain independent selections; confirmation rejects stale votes and snapshots recipes', () => {
  let s = seedSession().spaces[0]
  s = execute(
    s,
    'local-me',
    'meal.create',
    { name: '晚餐', date: '2026-10-20', diners: s.members.map((m) => m.id), servings: 3 },
    env
  ).space
  s = execute(
    s,
    'local-yuan',
    'meal.choose',
    { mealId: 'meal', dishId: 'fish', selected: true },
    env
  ).space
  s = execute(
    s,
    'local-me',
    'meal.choose',
    { mealId: 'meal', dishId: 'fish', selected: true },
    env
  ).space
  assert.deepEqual(s.meals[0].selections['local-yuan'], ['fish'])
  assert.throws(
    () => execute(s, 'local-me', 'meal.confirm', { mealId: 'meal', revision: 1 }, env),
    /其他成员/
  )
  const before = s.batches
  s = execute(
    s,
    'local-me',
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
        'local-yuan',
        'meal.choose',
        { mealId: 'meal', dishId: 'soup', selected: true },
        env
      ),
    /锁定/
  )
})
test('hard allergy constraints apply to recommendation candidates and meal selection', () => {
  let s = seedSession().spaces[0]
  s.members[1].allergies = ['鱼类']
  assert.throws(
    () =>
      execute(
        s,
        'local-me',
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
    'local-me',
    'meal.create',
    { name: '晚餐', date: '2026-10-20', diners: s.members.map((m) => m.id), servings: 3 },
    env
  ).space
  assert.throws(
    () =>
      execute(
        s,
        'local-yuan',
        'meal.choose',
        { mealId: 'meal', dishId: 'greens', selected: true },
        env
      ),
    /尚未人工核对/
  )
  assert.throws(
    () =>
      execute(
        s,
        'local-me',
        'meal.create',
        { name: '错误', date: '2026-02-31', diners: ['local-me'] },
        env
      ),
    /真实日期/
  )
})
