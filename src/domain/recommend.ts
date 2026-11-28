import { conflict, day, memberOf, normalizeIngredient, requireThat } from './index.ts'
import { foodName } from './foods.ts'
import type { Space, Dish, Ingredient, Member } from './index.ts'
export interface Weather {
  city: string
  temperature: number
  code: number
  fetchedAt: number
  latitude?: number
  longitude?: number
}
export interface Recommendation {
  dish: Dish
  score: number
  reasons: string[]
  missing: Ingredient[]
  role?: '主菜' | '配菜' | '汤羹' | '加菜'
}
export function ingredientKey(i: Pick<Ingredient, 'name' | 'unit'>) {
  return i.name + '|' + i.unit
}
export function requirements(dishes: Dish[], servings: number): Ingredient[] {
  const map = new Map<string, Ingredient>()
  for (const d of dishes)
    for (const raw of d.ingredients) {
      const i = normalizeIngredient(raw),
        key = ingredientKey(i),
        qty = (i.qty * servings) / d.servings
      const old = map.get(key)
      map.set(key, { ...i, qty: Math.round(((old?.qty || 0) + qty) * 1000) / 1000 })
    }
  return [...map.values()]
}
export function available(s: Space, now: number): Map<string, number> {
  const map = new Map<string, number>()
  for (const b of s.batches) {
    if (b.qty <= 0 || (b.expiresOn && b.expiresOn < day(now))) continue
    const key = ingredientKey(b)
    map.set(key, (map.get(key) || 0) + b.qty)
  }
  return map
}
/** 食材页只记录名称与有无，没有数量；同名食材按「家里有」视为够用。 */
export function pantryNames(s: Space): Set<string> {
  return new Set((s.pantry || []).filter((item) => item.present).map((item) => foodName(item.name)))
}
export function shortages(s: Space, dishes: Dish[], servings: number, now: number): Ingredient[] {
  const inventory = available(s, now),
    atHome = pantryNames(s)
  return requirements(dishes, servings)
    .map((i) => ({
      ...i,
      qty: atHome.has(i.name)
        ? 0
        : Math.round(Math.max(0, i.qty - (inventory.get(ingredientKey(i)) || 0)) * 1000) / 1000,
    }))
    .filter((i) => i.qty > 0)
}
export function recommend(
  s: Space,
  options: {
    diners: string[]
    servings: number
    maxMinutes: number
    inventoryOnly: boolean
    light: boolean
    excludeRecent: boolean
    now: number
    weather?: Weather
    excludeIds?: string[]
    existingDishIds?: string[]
    avoids?: string[]
    allergies?: string[]
  }
): Recommendation[] {
  requireThat(options.diners.length > 0, '先选择就餐成员')
  const diners = options.diners.map((id) => memberOf(s, id)),
    stock = available(s, options.now),
    atHome = pantryNames(s)
  if (options.avoids?.length || options.allergies?.length)
    diners.push({
      id: 'meal-only',
      name: '本餐',
      role: 'member',
      preferences: [],
      allergies: options.allergies || [],
      avoids: options.avoids || [],
    })
  const recent = s.meals
    .filter((m) => m.status === 'completed' && (m.completedAt || 0) > options.now - 3 * 86400000)
    .flatMap((m) => m.dishes.map((d) => d.id))
  const candidates = s.dishes
    .filter(
      (d) =>
        !d.archived &&
        !conflict(d, diners, s.dietOptions) &&
        d.minutes <= options.maxMinutes &&
        !(options.excludeIds || []).includes(d.id) &&
        !(options.existingDishIds || []).includes(d.id) &&
        (!options.excludeRecent || !recent.includes(d.id))
    )
    .map((d): Recommendation => {
      const missing = shortages(s, [d], options.servings, options.now),
        reasons: string[] = []
      let score = 0
      const votes = Object.values(s.wishes).filter((ids) => ids.includes(d.id)).length
      if (votes) {
        score += votes * 12
        reasons.push(votes + ' 位家人最近想吃')
      }
      const needs = requirements([d], options.servings),
        covered = needs.filter(
          (i) => atHome.has(i.name) || (stock.get(ingredientKey(i)) || 0) >= i.qty
        ).length
      score += (covered / Math.max(needs.length, 1)) * 22
      if (covered) reasons.push(covered + ' 项食材家中已有')
      const expiring = s.batches.filter(
        (b) =>
          b.qty > 0 &&
          b.expiresOn &&
          b.expiresOn >= day(options.now) &&
          b.expiresOn <= day(options.now + 3 * 86400000) &&
          needs.some((i) => ingredientKey(i) === ingredientKey(b))
      )
      if (expiring.length) {
        score += 30
        reasons.push('优先消耗临期' + expiring[0].name)
      }
      const preferences = diners.flatMap((m) => m.preferences)
      if (
        (options.light || preferences.some((p) => /清淡|少油/.test(p))) &&
        d.tags.some((t) => /少油|蔬菜/.test(t))
      ) {
        score += 15
        reasons.push('符合少油或蔬菜优先偏好')
      }
      if (preferences.some((p) => /蛋白质/.test(p)) && d.tags.some((t) => /蛋白/.test(t))) {
        score += 10
        reasons.push('符合提高蛋白质比例的目标')
      }
      if (recent.includes(d.id)) {
        score -= 25
        reasons.push('最近吃过，适当降低重复')
      }
      if (options.weather && options.weather.temperature < 20 && d.category === '汤羹') {
        score += 5
        reasons.push('天气偏凉，搭配一份热汤')
      }
      if (options.weather && options.weather.temperature > 28 && d.category === '轻食') {
        score += 5
        reasons.push('天气较热，选择清爽搭配')
      }
      const actualMonth = Number(day(options.now).slice(5, 7)),
        month =
          options.weather?.latitude !== undefined && options.weather.latitude < 0
            ? ((actualMonth + 5) % 12) + 1
            : actualMonth
      if (month >= 9 && month <= 11 && d.ingredients.some((i) => i.name === '南瓜')) {
        score += 4
        reasons.push('秋季时令食材')
      }
      if (!reasons.length) reasons.push('来自家人的共享菜品库')
      return { dish: d, score, reasons, missing }
    })
    .filter((r) => !options.inventoryOnly || !r.missing.length)
    .sort((a, b) => b.score - a.score || a.dish.id.localeCompare(b.dish.id))
  const chosen: Recommendation[] = []
  const existing = s.dishes.filter((d) => (options.existingDishIds || []).includes(d.id))
  const fits = (item: Recommendation) => {
    const dishes = [...existing, ...chosen.map((r) => r.dish), item.dish]
    return (
      dishes.reduce((total, dish) => total + dish.minutes, 0) <= options.maxMinutes &&
      (!options.inventoryOnly || !shortages(s, dishes, options.servings, options.now).length)
    )
  }
  for (const category of ['主菜', '配菜', '汤羹'] as const) {
    const item = candidates.find(
      (r) =>
        !chosen.includes(r) &&
        fits(r) &&
        (category === '主菜'
          ? !['轻食', '汤羹'].includes(r.dish.category)
          : category === '配菜'
            ? r.dish.category === '轻食'
            : r.dish.category === '汤羹')
    )
    if (item) {
      item.role = category
      chosen.push(item)
    }
  }
  for (const item of candidates) {
    if (chosen.length >= 3) break
    if (!chosen.includes(item) && fits(item)) {
      item.role = '加菜'
      chosen.push(item)
    }
  }
  return chosen
}
