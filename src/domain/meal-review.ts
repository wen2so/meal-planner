import { memberOf, mealOf, selectedIds, strings, servingsValue, conflict, day } from './index.ts'
import type { Space, Dish } from './index.ts'
import { requirements, shortages } from './recommend.ts'
import { memberConstraints } from './foods.ts'
import { mealDish, mealPeople } from './meal-candidates.ts'

export interface ReviewInput {
  mealId?: string
  revision?: number
  dishIds?: string[]
  diners?: string[]
  servings?: number
  retry?: boolean
}
export interface MealReview {
  status: 'missing' | 'running' | 'done' | 'failed'
  contextHash?: string
  createdAt?: number
  summary?: string
  strengths?: string[]
  suggestions?: { text: string; dishIds: string[] }[]
  limitations?: string[]
  message?: string
  dishes?: { id: string; name: string }[]
  hardChecks?: { dishId: string; reason: string }[]
  servings?: number
  dinersCount?: number
}
/** 从当前空间重建点评事实；客户端只提供目标，模型不参与数量、禁忌和权限判断。 */
export function mealReviewContext(space: Space, actorId: string, input: ReviewInput, now: number) {
  memberOf(space, actorId)
  const meal = input.mealId ? mealOf(space, input.mealId) : undefined
  if (meal) {
    if (meal.status === 'cancelled') throw new Error('已取消餐次无法点评')
    if (input.revision !== undefined && meal.revision !== input.revision)
      throw new Error('菜单已变化，请刷新后点评')
  }
  const diners = meal ? meal.diners : strings(input.diners || [])
  const people = space.members.filter((member) => diners.includes(member.id))
  // 确认后的餐次保留快照；成员后来退出不应让历史点评永久失效。
  const missingDiners = people.length !== diners.length
  if (
    !diners.length ||
    diners.length > 20 ||
    (missingDiners && (!meal || meal.status === 'collecting'))
  )
    throw new Error('就餐成员已变化，请先调整菜单')
  const servings = servingsValue(meal?.servings ?? input.servings)
  let dishes: Dish[]
  if (meal && meal.status !== 'collecting') dishes = meal.dishes
  else {
    const ids = meal
      ? [...new Set([...selectedIds(meal), ...strings(input.dishIds || [])])]
      : strings(input.dishIds || [])
    dishes = ids.map((id) => {
      const dish = mealDish(space, meal, id)
      if (!dish) throw new Error('菜品已变化，请重新选择')
      return dish
    })
  }
  if (!dishes.length || dishes.length > 20) throw new Error('请选择 1–20 道菜后点评')
  dishes = [...dishes].sort((a, b) => a.id.localeCompare(b.id))
  const constraints = [
    ...people.flatMap(memberConstraints),
    ...memberConstraints({
      allergies: meal?.allergies || [],
      preferences: [],
      avoids: meal?.avoids || [],
    }),
  ]
  return {
    version: 1,
    mealId: meal?.id,
    date: meal?.date || day(now),
    servings,
    dinersCount: people.length,
    preferences: [
      ...new Set(people.flatMap((m) => m.preferences.filter((p) => !p.startsWith('不吃')))),
    ],
    constraints: constraints
      .filter((c) => c.status === 'known')
      .map((c) => ({ kind: c.kind, label: c.label })),
    unknownConstraintCount: constraints.filter((c) => c.status !== 'known').length,
    dishes: dishes.map((d) => ({
      id: d.id,
      name: d.name,
      revision: d.revision,
      category: d.category,
      tags: d.tags,
      wishCount: people.filter((member) => (space.wishes[member.id] || []).includes(d.id)).length,
      ingredients: requirements([d], servings),
      allergens: d.allergens,
      verified: d.verified,
      minutes: d.minutes,
      methodExcerpt: d.steps.join('；').slice(0, 600),
      partialMethod: d.steps.join('；').length > 600,
    })),
    hardChecks: dishes
      .map((d) => {
        const reason = conflict(d, meal ? mealPeople(space, meal) : people, space.dietOptions)
        return { dishId: d.id, reason: reason.includes('待核对') ? '配方或饮食约束待核对' : reason }
      })
      .filter((item) => item.reason),
    missing: shortages(space, dishes, servings, now),
    expiring: space.batches
      .filter(
        (b) =>
          b.qty > 0 &&
          b.expiresOn &&
          b.expiresOn >= day(now) &&
          b.expiresOn <= day(now + 3 * 86400000) &&
          dishes.some((d) => d.ingredients.some((i) => i.name === b.name))
      )
      .map((b) => ({ name: b.name, qty: b.qty, unit: b.unit, expiresOn: b.expiresOn })),
    totalSequentialMinutes: dishes.reduce((sum, d) => sum + d.minutes, 0),
    recent: space.meals
      .filter(
        (m) =>
          m.id !== meal?.id && m.status === 'completed' && (m.completedAt || 0) > now - 3 * 86400000
      )
      .slice(0, 12)
      .map((m) => ({
        date: m.date,
        dishes: m.dishes.map((d) => ({
          name: d.name,
          ingredients: d.ingredients.map((i) => i.name),
        })),
        ...(m.feedbackExplicit ? { feedback: m.feedback } : {}),
      })),
  }
}
