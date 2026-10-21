import type { PlannerContext } from './context'
import type { Space } from '../domain'
import { day } from '../domain'
import { mealSlot } from './format'

export function collectingMealFor(s: Space, actorId: string, preferredId = '') {
  const preferred = s.meals.find(
    (m) => m.id === preferredId && m.status === 'collecting' && m.diners.includes(actorId)
  )
  return (
    preferred ||
    s.meals.find((m) => m.status === 'collecting' && m.diners.includes(actorId)) ||
    undefined
  )
}

export async function addDishToMeal(p: PlannerContext, s: Space, dishId: string) {
  const target = collectingMealFor(s, p.session.actorId, p.mealId)
  if (target) {
    await p.run('meal.chooseMany', { mealId: target.id, dishIds: [dishId] })
    p.go('meal', target.id)
    return { mealId: target.id, created: false }
  }
  const id = await p.run('meal.create', {
    name: mealSlot(),
    date: day(Date.now()),
    diners: s.members.map((m) => m.id),
    servings: s.members.length,
    dishIds: [dishId],
  })
  p.go('meal', String(id))
  return { mealId: String(id), created: true }
}
