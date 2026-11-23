import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { ROUTES, TAB_SCREENS, routeUrl } from '../src/services/navigation.ts'
test('every native route has a page and configuration, and recipe and meal ids stay separate', () => {
  assert.deepEqual(TAB_SCREENS, ['home', 'menu', 'inventory'])
  for (const route of Object.values(ROUTES)) {
    assert.ok(existsSync('src' + route + '.tsx'), route)
    assert.ok(existsSync('src' + route + '.config.ts'), route)
  }
  assert.equal(
    routeUrl('detail', 'dish-a', { mealId: 'meal-b', origin: 'meal' }),
    '/pages/detail/index?mealId=meal-b&origin=meal&dishId=dish-a'
  )
  assert.equal(
    routeUrl('meal', 'meal-new', { mealId: 'meal-old' }),
    '/pages/meal/index?mealId=meal-new'
  )
})
