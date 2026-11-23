import Taro from '@tarojs/taro'
import type { PlannerContext } from './context'
import type { Space } from '../domain'
import { day } from '../domain'
import { mealSlot } from './format'
import { newId } from './ids'

export function collectingMealFor(s: Space, actorId: string, preferredId = '') {
  const preferred = s.meals.find(
    (m) => m.id === preferredId && m.status === 'collecting' && m.diners.includes(actorId)
  )
  return (
    preferred ||
    s.meals.find(
      (m) => m.date === day(Date.now()) && m.status === 'collecting' && m.diners.includes(actorId)
    ) ||
    undefined
  )
}

export async function addDishToMeal(p: PlannerContext, s: Space, dishId: string, forceNew = false) {
  const choices = forceNew
    ? []
    : s.meals.filter(
        (meal) =>
          meal.date === day(Date.now()) &&
          meal.status === 'collecting' &&
          meal.diners.includes(p.session.actorId)
      )
  let target = forceNew ? undefined : collectingMealFor(s, p.session.actorId, p.mealId)
  if (choices.length > 1 && !choices.some((meal) => meal.id === p.mealId)) {
    const picked = await Taro.showActionSheet({
      itemList: choices.map((meal) => meal.date + ' · ' + meal.name),
    }).catch(() => null)
    if (!picked) return
    target = choices[picked.tapIndex]
  }
  if (target) {
    await p.run('meal.chooseMany', { mealId: target.id, dishIds: [dishId] })
    p.setMealTarget(target.id)
    return { mealId: target.id, created: false }
  }
  const id = await p.run(forceNew ? 'meal.create' : 'meal.open', {
    name: mealSlot(),
    date: day(Date.now()),
    diners: s.members.map((m) => m.id),
    servings: s.members.length,
    dishIds: [dishId],
    requestId: newId(),
  })
  p.setMealTarget(String(id))
  return { mealId: String(id), created: true }
}
