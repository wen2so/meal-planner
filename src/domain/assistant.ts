import {
  day,
  memberOf,
  mealOf,
  mealDishes,
  servingsValue,
  strings,
  requireThat,
  conflict,
} from './index.ts'
import type { Dish, Space } from './index.ts'
import { memberConstraints, inputTags } from './foods.ts'
import { recommend, requirements } from './recommend.ts'
import { defaultDietOptions } from './diet.ts'
import { pantryItems } from './pantry.ts'
import { foodName } from './foods.ts'

export type AssistantKind =
  | 'meal.plan'
  | 'recipe.draft'
  | 'recipe.simple'
  | 'stock.parse'
  | 'cooking.guide'
export interface AssistantInput {
  kind: AssistantKind
  text?: string
  photo?: string
  dishId?: string
  mealId?: string
  revision?: number
  date?: string
  mealName?: string
  mealPreference?: string
  diners?: string[]
  servings?: number
  maxMinutes?: number
  inventoryOnly?: boolean
  usePantry?: boolean
  avoids?: string[]
  allergies?: string[]
  weather?: { city: string; temperature: number; code: number; fetchedAt: number }
  previousTaskId?: string
  swapId?: string
  variant?: number
  retry?: boolean
}
export interface StockDraft {
  name: string
  qty?: number
  unit: string
  place?: string
  expiresOn?: string
}
export interface AssistantOutput {
  summary: string
  checks: string[]
  dishes?: { id: string; reason: string; recipe?: Partial<Dish> }[]
  recipe?: Partial<Dish>
  items?: StockDraft[]
  guide?: { dishId: string; stepIndex: number; text: string }[]
}
export interface AssistantTask {
  id: string
  kind: AssistantKind
  status: 'running' | 'done' | 'failed'
  createdAt: number
  contextHash: string
  output?: AssistantOutput
  errorCode?: 'AI_TIMEOUT' | 'AI_UPSTREAM' | 'AI_FORMAT' | 'AI_ERROR'
  message?: string
  remaining?: number
}

/** 仅从服务端正式数据建立上下文，身份和权限不交给模型。 */
export function assistantContext(space: Space, actor: string, input: AssistantInput, now: number) {
  memberOf(space, actor)
  requireThat(
    ['meal.plan', 'recipe.draft', 'recipe.simple', 'stock.parse', 'cooking.guide'].includes(
      input.kind
    ),
    '不支持这项助手任务'
  )
  requireThat(
    !input.text || (typeof input.text === 'string' && input.text.length <= 4000),
    '请把描述控制在 4000 字以内'
  )
  const meal = input.mealId ? mealOf(space, input.mealId) : undefined
  if (input.kind === 'cooking.guide')
    requireThat(meal?.status === 'cooking', '先确认菜单，再安排做饭顺序')
  const diners = meal?.diners || strings(input.diners || space.members.map((m) => m.id))
  const people = diners.map((id) => memberOf(space, id))
  const temporaryAvoids = [
    ...new Set([
      ...strings(input.avoids === undefined ? meal?.avoids || [] : input.avoids),
      ...intentAvoids(input.text || ''),
    ]),
  ]
  const temporaryAllergies = strings(
    input.allergies === undefined ? meal?.allergies || [] : input.allergies
  )
  const constrainedPeople = [
    ...people,
    {
      id: 'meal-only',
      name: '本餐',
      role: 'member' as const,
      preferences: [],
      allergies: temporaryAllergies,
      avoids: temporaryAvoids,
    },
  ]
  requireThat(people.length > 0, '请先选择就餐成员')
  const servings = servingsValue(
    (input.usePantry ? input.servings : undefined) ??
      meal?.servings ??
      input.servings ??
      people.length
  )
  const pantry = input.usePantry
    ? pantryItems(space, now)
        .filter((item) => item.present)
        .map((item) => item.name)
        .sort()
    : []
  const ranked =
    input.kind === 'meal.plan'
      ? recommend(space, {
          diners,
          servings,
          maxMinutes: 300,
          inventoryOnly: false,
          light: true,
          excludeRecent: false,
          avoids: temporaryAvoids,
          allergies: temporaryAllergies,
          now,
        })
      : []
  const top = new Set(ranked.map((r) => r.dish.id))
  const score = (dish: Dish) => {
    const notes = [dish.name, dish.description, ...dish.steps].join(' ')
    const ingredients = new Set(dish.ingredients.map((item) => foodName(item.name)))
    return pantry.filter((name) => ingredients.has(name) || notes.includes(name)).length
  }
  const candidates = [
    ...ranked.map((r) => r.dish),
    ...space.dishes.filter((d) => !d.archived && !top.has(d.id)),
  ].filter((d) => !conflict(d, constrainedPeople, space.dietOptions))
  if (input.usePantry) candidates.sort((a, b) => score(b) - score(a))
  // 整餐搭配只需引用已有菜 ID；省略完整步骤可明显缩小模型输入并加快返回。
  const describe = (d: Dish, withSteps = true) => ({
    id: d.id,
    name: d.name,
    category: d.category,
    minutes: d.minutes,
    servings: d.servings,
    ingredients: d.ingredients,
    ...(input.usePantry ? { description: d.description, steps: d.steps.slice(0, 5) } : {}),
    ...(withSteps ? { steps: d.steps } : {}),
    allergens: d.allergens,
    verified: d.verified,
    wishCount: people.filter((m) => space.wishes[m.id]?.includes(d.id)).length,
  })
  return {
    version: 1,
    kind: input.kind,
    date: meal?.date || input.date || day(now),
    servings,
    dinersCount: people.length,
    preferences: [...new Set(people.flatMap((m) => m.preferences))],
    constraints: [
      ...people.flatMap(memberConstraints),
      ...memberConstraints({
        allergies: temporaryAllergies,
        preferences: [],
        avoids: temporaryAvoids,
      }),
    ].map((c) => ({ kind: c.kind, label: c.label, input: c.input, status: c.status })),
    dietMappings: (space.dietOptions ?? defaultDietOptions())
      .filter((option) =>
        constrainedPeople.some((person) =>
          (option.kind === 'allergen' ? person.allergies : person.avoids || []).includes(
            option.name
          )
        )
      )
      .map(({ kind, name, aliases }) => ({ kind, name, aliases })),
    candidates:
      input.kind === 'meal.plan' ? candidates.slice(0, 40).map((d) => describe(d, false)) : [],
    currentDishes: meal
      ? mealDishes(space, meal).map((d) => describe(d, input.kind === 'cooking.guide'))
      : [],
    recipe: input.dishId
      ? space.dishes.filter((d) => d.id === input.dishId && !d.archived).map((d) => describe(d))[0]
      : undefined,
    stock: input.usePantry
      ? pantry.map((name) => ({ name }))
      : input.kind === 'recipe.simple'
        ? []
        : space.batches
            .filter((b) => b.qty > 0)
            .map(({ name, qty, unit, place, expiresOn }) => ({
              name,
              qty,
              unit,
              place,
              expiresOn,
              expired: !!expiresOn && expiresOn < day(now),
            })),
    recent:
      input.kind === 'recipe.simple'
        ? []
        : space.meals
            .filter((m) => m.status === 'completed')
            .slice(0, 8)
            .map((m) => ({
              date: m.date,
              dishes: m.dishes.map((d) => d.name),
              feedback: m.feedbackExplicit ? m.feedback : undefined,
            })),
    requirements: meal ? requirements(mealDishes(space, meal), servings) : [],
    mealRevision: meal?.revision,
    inventoryRevision: space.inventoryRevision || 0,
    text: input.text || '',
    mealName: meal?.name || String(input.mealName || '用餐').slice(0, 24),
    ...(input.mealPreference !== undefined ? { mealPreference: input.mealPreference } : {}),
    maxMinutes: input.maxMinutes || 60,
    inventoryOnly: !!input.inventoryOnly,
    temporaryAvoids,
    temporaryAllergies,
    weather:
      input.weather &&
      Number.isFinite(input.weather.temperature) &&
      Math.abs(input.weather.temperature) < 90 &&
      now - input.weather.fetchedAt < 3 * 3600000
        ? {
            city: String(input.weather.city).slice(0, 30),
            temperature: input.weather.temperature,
            code: input.weather.code,
          }
        : undefined,
  }
}

/** 明确的食材排除只作用于本餐，不修改家人的长期偏好。 */
export function intentAvoids(text: string): string[] {
  const matches = [
    ...text.matchAll(/(?:不吃|不要放|不要|不放|别放|不加|别加|去掉)([^，。；;！!？?\n]{1,30})/g),
  ].map((m) => m[1].trim())
  return inputTags(
    matches
      .filter((v) => !/^(太|那么|过于|很)?(油|咸|甜|复杂|麻烦|重复)/.test(v))
      .map((v) => (v === '辣' ? '辣椒' : v))
      .join('、'),
    'avoid'
  )
}
