import {
  recipe,
  mealOf,
  memberOf,
  requireThat,
  strings,
  selectedIds,
  conflict,
  servingsValue,
  text,
  validDate,
  canManageMeal,
  copy,
} from './index.ts'
import { shortages } from './recommend.ts'
import { INPUT_LIMITS } from './validation.ts'
import type { Space, Meal, Dish, Env } from './index.ts'

/** 优先读取确认时的快照；点菜中的临时配方只属于当前餐次。 */
export function mealDish(space: Space, meal: Meal | undefined, id: string): Dish | undefined {
  if (meal && meal.status !== 'collecting' && meal.status !== 'cancelled')
    return meal.dishes.find((dish) => dish.id === id)
  return (
    meal?.candidates?.find((dish) => dish.id === id) ||
    space.dishes.find((dish) => dish.id === id && !dish.archived)
  )
}
export function mealDishes(space: Space, meal: Meal): Dish[] {
  return meal.status === 'collecting'
    ? selectedIds(meal)
        .map((id) => mealDish(space, meal, id))
        .filter((d): d is Dish => !!d)
    : meal.dishes
}
export function mealPeople(space: Space, meal: Pick<Meal, 'diners' | 'avoids' | 'allergies'>) {
  const people = space.members.filter((m) => meal.diners.includes(m.id))
  if (meal.avoids?.length || meal.allergies?.length)
    people.push({
      id: 'meal-only',
      name: '本餐',
      role: 'member',
      preferences: [],
      allergies: meal.allergies || [],
      avoids: meal.avoids || [],
    })
  return people
}
function editable(space: Space, actor: string, data: Record<string, unknown>) {
  const meal = mealOf(space, data.mealId)
  requireThat(meal.status === 'collecting', '菜单已确认，请先回到选菜状态', 'CONFLICT')
  requireThat(meal.diners.includes(actor), '仅当餐就餐成员可以选菜', 'FORBIDDEN')
  requireThat(meal.revision === data.revision, '家人刚更新了选择，请核对最新菜单', 'CONFLICT')
  return meal
}
function setSelection(space: Space, meal: Meal, actor: string, ids: string[]) {
  requireThat(ids.length <= 20, '一餐最多选择 20 道菜')
  const people = mealPeople(space, meal)
  for (const id of ids) {
    const dish = mealDish(space, meal, id)
    requireThat(dish, '菜品不存在或已归档')
    const why = conflict(dish, people, space.dietOptions)
    requireThat(!why, `${dish.name}：${why}`)
  }
  meal.selections[actor] = ids
  requireThat(selectedIds(meal).length <= 20, '大家合计最多选择 20 道菜')
  meal.revision++
}

/** 批量替换只作用于本人；临时菜谱和选择在同一次领域事务中保存。 */
export function applyMealCandidate(
  space: Space,
  actor: string,
  action: string,
  data: Record<string, unknown>,
  env: Env
): unknown {
  if (action === 'dish.collect') {
    const meal = mealOf(space, data.mealId)
    const dish = mealDish(space, meal, String(data.dishId))
    requireThat(dish, '这餐中找不到这道菜')
    const source = meal.id + ':' + dish.id
    const existing = space.dishes.find((d) => d.collectedFrom === source)
    if (existing) return existing.id
    requireThat(space.dishes.length < 500, '当前空间最多维护 500 道菜品')
    const saved = recipe({ ...dish }, {}, actor, env)
    saved.allergenReview = copy(dish.allergenReview || [])
    saved.source = dish.source
    saved.collectedFrom = source
    space.dishes.push(saved)
    space.tags = [...new Set([...(space.tags || []), ...saved.tags])]
    return saved.id
  }
  if (action === 'meal.recipe.update') {
    const meal = mealOf(space, data.mealId)
    requireThat(canManageMeal(space, actor, meal), '请由发起人或管理员调整本餐配方', 'FORBIDDEN')
    requireThat(
      meal.status === 'collecting' && meal.revision === data.revision,
      '菜单已变化，请回到选菜状态后核对',
      'CONFLICT'
    )
    const old = meal.candidates?.find((dish) => dish.id === data.id)
    requireThat(old, '本餐临时配方不存在')
    const updated = recipe(data, old, actor, env)
    space.tags = [...new Set([...(space.tags || []), ...updated.tags])]
    updated.source = old.source
    meal.candidates = meal.candidates!.map((dish) => (dish.id === old.id ? updated : dish))
    meal.revision++
    return old.id
  }
  if (action === 'meal.selection.set') {
    const meal = editable(space, actor, data)
    setSelection(space, meal, actor, strings(data.dishIds))
    return meal.id
  }
  let meal: Meal
  const previous = action === 'meal.repeat' ? mealOf(space, data.sourceMealId) : undefined
  if (previous) {
    requireThat(previous.status === 'completed', '请选择已经完成的用餐记录')
    requireThat(previous.revision === data.sourceRevision, '这份记录已变化，请重新打开', 'CONFLICT')
    requireThat(!data.mealId, '请为今天重新安排一餐')
  }
  if (data.mealId) meal = editable(space, actor, data)
  else {
    const diners = strings(data.diners)
    requireThat(
      diners.length > 0 && diners.length <= 20 && diners.includes(actor),
      '请选择包括自己在内的就餐成员'
    )
    diners.forEach((id) => memberOf(space, id))
    meal = {
      id: env.id(),
      name: text(data.name, '餐次名称', 24),
      date: validDate(data.date),
      diners,
      creatorId: actor,
      servings: servingsValue(data.servings),
      status: 'collecting',
      selections: {},
      dishes: [],
      revision: 0,
    }
    space.meals.unshift(meal)
  }
  if (previous) {
    const wanted = strings(data.dishIds)
    requireThat(wanted.length > 0 && wanted.length <= 20, '请选择 1–20 道菜')
    const ids = wanted.map((id) => {
      const old = previous.dishes.find((d) => d.id === id)
      requireThat(old, '记录中找不到这道菜')
      const dish = recipe({ ...old }, {}, actor, env)
      dish.allergenReview = copy(old.allergenReview || [])
      dish.source = old.source
      meal.candidates ||= []
      meal.candidates.push(dish)
      return dish.id
    })
    setSelection(space, meal, actor, ids)
    return meal.id
  }
  requireThat(
    Array.isArray(data.recipes || []) && ((data.recipes as unknown[]) || []).length <= 20,
    '请核对本餐新菜'
  )
  if (data.avoids !== undefined) meal.avoids = strings(data.avoids)
  if (data.allergies !== undefined) meal.allergies = strings(data.allergies)
  if (canManageMeal(space, actor, meal)) {
    if (data.mealPreference !== undefined) {
      requireThat(
        typeof data.mealPreference === 'string' &&
          data.mealPreference.trim().length <= INPUT_LIMITS.mealPreference,
        `本餐偏好最多 ${INPUT_LIMITS.mealPreference} 字`
      )
      meal.preference = data.mealPreference.trim()
    }
    if (data.planServings !== undefined) meal.servings = servingsValue(data.planServings)
  }
  const mapping = new Map<string, string>()
  const reviewed = strings(data.reviewedRecipeIds || [])
  for (const raw of (data.recipes || []) as Record<string, unknown>[]) {
    const key = text(raw.id, '新菜标识', 100)
    requireThat(!mapping.has(key), '新菜标识重复')
    const dish = recipe({ ...raw, verified: reviewed.includes(key) }, {}, actor, env)
    space.tags = [...new Set([...(space.tags || []), ...dish.tags])]
    dish.source = 'ai'
    mapping.set(key, dish.id)
    meal.candidates ||= []
    requireThat(meal.candidates.length < 40, '这餐的临时配方较多，请先整理')
    meal.candidates.push(dish)
  }
  const ids = strings(data.dishIds).map((id) => mapping.get(id) || id)
  const previousIds = data.addToSelection === true ? meal.selections[actor] || [] : []
  setSelection(space, meal, actor, [...new Set([...previousIds, ...ids])])
  meal.assistantDishIds = [...new Set(ids)]
  if (data.inventoryOnly)
    requireThat(
      !shortages(space, mealDishes(space, meal), meal.servings, env.now).length,
      '现有库存不足以完成这份搭配，请核对食材或调整条件'
    )
  return meal.id
}
