import type { PlannerContext } from './context'
import type { Space } from '../domain'
import { day } from '../domain'
export async function addDishToMeal(p: PlannerContext, s: Space, dishId: string) {
  const target =
    s.meals.find((m) => m.id === p.mealId && m.status === 'collecting') ||
    s.meals.find((m) => m.status === 'collecting')
  if (target) {
    await p.run('meal.choose', { mealId: target.id, dishId, selected: true })
    p.go('meal', target.id)
  } else {
    const id = await p.run('meal.create', {
      name: '晚餐',
      date: day(Date.now()),
      diners: s.members.map((m) => m.id),
      servings: s.members.length,
      dishIds: [dishId],
    })
    p.go('meal', String(id))
  }
}
