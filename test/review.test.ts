import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conflict } from '../src/domain/index.ts'
import { memberConstraints } from '../src/domain/foods.ts'
import { sampleSpace } from './fixture.ts'

test('custom dietary choices can be used without a manual-review queue', () => {
  const space = sampleSpace()
  const member = space.members[0]
  const dish = space.dishes[0]
  member.preferences = []
  member.allergies = ['芒果']
  dish.verified = false
  dish.allergens = []
  assert.equal(memberConstraints(member)[0].status, 'known')
  assert.equal(conflict(dish, [member], space.dietOptions), '')
  dish.allergens = ['芒果']
  assert.match(conflict(dish, [member], space.dietOptions), /冲突/)
})
