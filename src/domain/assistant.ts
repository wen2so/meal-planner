import { day, memberOf, mealOf, mealDishes, servingsValue, strings, requireThat } from './index.ts'
import type { Dish, Space } from './index.ts'
import { memberConstraints } from './foods.ts'
import { recommend, requirements } from './recommend.ts'

export type AssistantKind = 'meal.plan' | 'recipe.draft' | 'stock.parse' | 'cooking.guide'
export interface AssistantInput {
  kind: AssistantKind
  text?: string
  photo?: string
  dishId?: string
  mealId?: string
  revision?: number
  date?: string
  diners?: string[]
  servings?: number
  maxMinutes?: number
  inventoryOnly?: boolean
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
  message?: string
  remaining?: number
}

/** 仅从服务端正式数据建立上下文，身份和权限不交给模型。 */
export function assistantContext(space: Space, actor: string, input: AssistantInput, now: number) {
  memberOf(space, actor)
  requireThat(
    ['meal.plan', 'recipe.draft', 'stock.parse', 'cooking.guide'].includes(input.kind),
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
  requireThat(people.length > 0, '请先选择就餐成员')
  const servings = servingsValue(meal?.servings ?? input.servings ?? people.length)
  const ranked = recommend(space, {
    diners,
    servings,
    maxMinutes: 300,
    inventoryOnly: false,
    light: true,
    excludeRecent: false,
    now,
  })
  const top = new Set(ranked.map((r) => r.dish.id))
  const candidates = [
    ...ranked.map((r) => r.dish),
    ...space.dishes.filter((d) => !d.archived && !top.has(d.id)),
  ].slice(0, 40)
  const describe = (d: Dish) => ({
    id: d.id,
    name: d.name,
    category: d.category,
    minutes: d.minutes,
    servings: d.servings,
    ingredients: d.ingredients,
    steps: d.steps,
    allergens: d.allergens,
    verified: d.verified,
    wishCount: people.filter((m) => space.wishes[m.id]?.includes(d.id)).length,
  })
  return {
    version: 1,
    kind: input.kind,
    date: input.date || meal?.date || day(now),
    servings,
    dinersCount: people.length,
    preferences: [...new Set(people.flatMap((m) => m.preferences))],
    constraints: people
      .flatMap(memberConstraints)
      .map((c) => ({ kind: c.kind, label: c.label, status: c.status })),
    candidates: input.kind === 'meal.plan' ? candidates.map(describe) : [],
    currentDishes: meal ? mealDishes(space, meal).map(describe) : [],
    recipe: input.dishId
      ? space.dishes.filter((d) => d.id === input.dishId && !d.archived).map(describe)[0]
      : undefined,
    stock: space.batches
      .filter((b) => b.qty > 0)
      .map(({ name, qty, unit, place, expiresOn }) => ({
        name,
        qty,
        unit,
        place,
        expiresOn,
        expired: !!expiresOn && expiresOn < day(now),
      })),
    recent: space.meals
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
    maxMinutes: input.maxMinutes || 60,
    inventoryOnly: !!input.inventoryOnly,
  }
}
