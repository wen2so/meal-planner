import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Dish, Member } from '../src/domain'
import { reviewSummary } from '../src/services/review.ts'

const member = (extra: Partial<Member> = {}): Member => ({
  id: 'a',
  name: '我',
  role: 'owner',
  preferences: [],
  allergies: [],
  ...extra,
})
const dish = (extra: Partial<Dish> = {}): Dish => ({
  id: 'd',
  name: '番茄炒蛋',
  category: '家常',
  photo: '',
  minutes: 10,
  servings: 2,
  ingredients: [{ name: '番茄', qty: 200, unit: 'g' }],
  steps: [],
  tags: [],
  allergens: [],
  verified: false,
  creatorId: 'a',
  revision: 1,
  ...extra,
})

test('未登记禁忌时，未核对配方不会进入阻断队列', () => {
  assert.equal(reviewSummary({ members: [member()], dishes: [dish()] }).total, 0)
  const summary = reviewSummary({
    members: [member({ allergies: ['花生'] })],
    dishes: [dish()],
  })
  assert.equal(summary.members.length, 0)
  assert.equal(summary.dishes.length, 1)
  assert.equal(summary.total, 1)
})

test('无法识别的饮食限制会进入成员队列并继续阻断点菜', () => {
  const summary = reviewSummary({
    members: [member({ avoids: ['老干妈'] })],
    dishes: [dish({ verified: true })],
  })
  assert.equal(summary.members.length, 1)
  assert.equal(summary.members[0].issues[0].status, 'needs_review')
  assert.equal(summary.dishes.length, 0)
  assert.equal(summary.total, 1)
})

test('已核对配方且食材明确时，不再出现在菜品队列', () => {
  const summary = reviewSummary({
    members: [member({ allergies: ['花生'] })],
    dishes: [dish({ verified: true })],
  })
  assert.equal(summary.dishes.length, 0)
})
