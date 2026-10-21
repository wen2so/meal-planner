import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSpace, execute, parseIngredients } from '../src/domain/index.ts'
const env = { now: 1792483200000, id: () => 'd1', random: () => 0.5 }
const data = {
  name: '番茄炒蛋',
  category: '家常',
  minutes: 15,
  servings: 2,
  ingredients: parseIngredients('西红柿 0.3 kg\n鸡蛋 3 个'),
  steps: ['炒熟'],
  allergens: ['蛋类'],
  verified: true,
}
test('recipes normalize compatible units without converting count to mass', () => {
  const s = execute(createSpace('s', '家', 'a', '我'), 'a', 'dish.create', data, env).space
  assert.deepEqual(s.dishes[0].ingredients, [
    { name: '番茄', qty: 300, unit: 'g' },
    { name: '鸡蛋', qty: 3, unit: '个' },
  ])
  assert.throws(() => parseIngredients('鸡蛋 很多 个'), /每行填写/)
  assert.throws(() => parseIngredients('鸡蛋 0 个'), /正数/)
})
test('recipe photos accept local files and server file IDs but reject arbitrary paths', () => {
  const space = createSpace('s', '家', 'a', '我')
  const withServerPhoto = execute(
    space,
    'a',
    'dish.create',
    { ...data, photo: 'spaces/s/a/photo.png' },
    env
  ).space
  assert.equal(withServerPhoto.dishes[0].photo, 'spaces/s/a/photo.png')
  assert.throws(
    () =>
      execute(space, 'a', 'dish.create', { ...data, photo: 'spaces/s/a/../../secret.png' }, env),
    /图片来源不受支持/
  )
  assert.throws(
    () => execute(space, 'a', 'dish.create', { ...data, photo: 'file:///etc/passwd' }, env),
    /图片来源不受支持/
  )
})
test('shared edits reject stale revisions and archival preserves the original record', () => {
  let s = execute(createSpace('s', '家', 'a', '我'), 'a', 'dish.create', data, env).space
  s = execute(
    s,
    'a',
    'dish.update',
    { ...data, id: 'd1', revision: 1, name: '少油版番茄炒蛋' },
    env
  ).space
  assert.throws(
    () => execute(s, 'a', 'dish.update', { ...data, id: 'd1', revision: 1 }, env),
    /其他成员修改/
  )
  s = execute(s, 'a', 'wish.toggle', { id: 'd1' }, env).space
  assert.deepEqual(s.wishes.a, ['d1'])
  s = execute(s, 'a', 'dish.archive', { id: 'd1', revision: 2 }, env).space
  assert.equal(s.dishes[0].archived, true)
  assert.equal(s.dishes[0].name, '少油版番茄炒蛋')
  assert.throws(() => execute(s, 'a', 'wish.toggle', { id: 'd1' }, env), /不存在/)
})
