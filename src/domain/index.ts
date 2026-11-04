/** Deterministic business rules for the mini-program. */
import { applyInventory } from './inventory.ts'
import { constraintReason, foodName, memberConstraints, reviewedFoodNames } from './foods.ts'
import type { FoodConstraint } from './foods.ts'
import { stableJson } from './commands.ts'
import { INPUT_LIMITS as L, INPUT_UNITS, rangeInputError, stepInputError } from './validation.ts'
import { applyMealCandidate, mealDish, mealPeople } from './meal-candidates.ts'
import { COMPACT_RETENTION, pruneSpace } from './retention.ts'
export { mealDish, mealDishes, mealPeople } from './meal-candidates.ts'
export type Role = 'owner' | 'admin' | 'member'
export interface Member {
  id: string
  name: string
  role: Role
  preferences: string[]
  allergies: string[]
  avoids?: string[]
  constraints?: FoodConstraint[]
}
export interface Ingredient {
  name: string
  qty: number
  unit: string
}
export interface Dish {
  id: string
  name: string
  category: string
  photo: string
  minutes: number
  servings: number
  ingredients: Ingredient[]
  steps: string[]
  tags: string[]
  allergens: string[]
  verified: boolean
  allergenReview?: string[]
  creatorId: string
  revision: number
  archived?: boolean
  source?: 'ai' | 'manual' | 'photo'
  collectedFrom?: string
}
export interface Batch {
  id: string
  name: string
  qty: number
  unit: string
  place: string
  expiresOn: string
  createdAt: number
}
export interface Movement {
  id: string
  batchId: string
  name: string
  delta: number
  unit: string
  reason: string
  actorId: string
  at: number
}
export interface Meal {
  id: string
  name: string
  date: string
  diners: string[]
  creatorId: string
  servings: number
  status: 'collecting' | 'cooking' | 'completed' | 'cancelled'
  selections: Record<string, string[]>
  dishes: Dish[]
  candidates?: Dish[]
  assistantDishIds?: string[]
  avoids?: string[]
  completedAt?: number
  feedback?: string
  feedbackExplicit?: boolean
  consumed?: Ingredient[]
  revision: number
}
export interface Draw {
  id: string
  mealId?: string
  candidateIds: string[]
  weights: number[]
  dishId: string
  actorId: string
  at: number
}
export interface Space {
  id: string
  name: string
  ownerId: string
  members: Member[]
  dishes: Dish[]
  wishes: Record<string, string[]>
  meals: Meal[]
  aiReviewEnabled?: boolean
  limits?: {
    review: { used: number; limit: number }
    assistant?: { used: number; limit: number }
  }
  batches: Batch[]
  movements: Movement[]
  draws: Draw[]
  invites: { token: string; expiresAt: number; remaining: number }[]
  receipts: Record<string, unknown>
  revision: number
  inventoryRevision?: number
}
export interface Env {
  now: number
  id: () => string
  random: () => number
}
export interface Outcome {
  space: Space
  result: unknown
}
export class DomainError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
    this.name = 'DomainError'
  }
}
export const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
export const requireThat: (
  condition: unknown,
  message: string,
  code?: string
) => asserts condition = (condition, message, code = 'INVALID') => {
  if (!condition) throw new DomainError(code, message)
}
export function text(v: unknown, label: string, max = 60): string {
  requireThat(
    typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max,
    `${label}需要填写，且不能超过 ${max} 字`
  )
  return v.trim()
}
export function amount(v: unknown, label: string, allowZero = false): number {
  const n = Number(v)
  requireThat(
    v !== '' &&
      v !== null &&
      v !== undefined &&
      Number.isFinite(n) &&
      (allowZero ? n >= 0 : n > 0) &&
      n <= 100000,
    `${label}必须是${allowZero ? '非负' : '正'}数，且不超过 100000`
  )
  return Math.round(n * 1000) / 1000
}
export const strings = (v: unknown, maxLength: number = L.tagLength, label = '列表'): string[] => {
  requireThat(
    Array.isArray(v) &&
      v.length <= L.tags &&
      v.every((x) => typeof x === 'string' && x.length <= maxLength),
    `${label}最多 100 项，每项不超过 ${maxLength} 字`
  )
  return [...new Set((v as string[]).map((s) => s.trim()).filter(Boolean))]
}
export function servingsValue(v: unknown): number {
  requireThat(!rangeInputError(v, 'servings'), rangeInputError(v, 'servings') || '份数不正确')
  const n = amount(v, '份数')
  requireThat(n >= 1 && n <= L.servings, '份数需为 1–20 人')
  return n
}
export function day(now: number): string {
  return new Date(now + 8 * 3600000).toISOString().slice(0, 10)
}
export function memberOf(s: Space, actorId: string): Member {
  const m = s.members.find((x) => x.id === actorId)
  requireThat(m, '你尚未加入这张餐桌', 'FORBIDDEN')
  return m
}
function manager(s: Space, actorId: string) {
  requireThat(memberOf(s, actorId).role !== 'member', '需要创建者或管理员权限', 'FORBIDDEN')
}
export function createSpace(id: string, name: string, actorId: string, nickname: string): Space {
  return {
    id,
    name: text(name, '餐桌名称', 24),
    ownerId: actorId,
    members: [
      {
        id: actorId,
        name: text(nickname, '昵称', 16),
        role: 'owner',
        preferences: [],
        allergies: [],
      },
    ],
    dishes: [],
    wishes: {},
    meals: [],
    batches: [],
    movements: [],
    draws: [],
    invites: [],
    receipts: {},
    revision: 1,
  }
}
export function normalizeIngredient(v: Ingredient): Ingredient {
  const aliases: Record<string, string> = {
    西红柿: '番茄',
    马铃薯: '土豆',
    克: 'g',
    千克: 'kg',
    毫升: 'ml',
    升: 'l',
  }
  let name = text(v.name, '食材名称', L.ingredient),
    qty = amount(v.qty, '食材数量'),
    unit = text(v.unit, '单位', L.unit).toLowerCase()
  name = foodName(name)
  unit = aliases[unit] || unit
  if (unit === 'kg') {
    qty *= 1000
    unit = 'g'
  }
  if (unit === 'l') {
    qty *= 1000
    unit = 'ml'
  }
  requireThat(
    INPUT_UNITS.filter((item) => item !== 'kg' && item !== 'l').includes(unit),
    '单位支持 g、kg、ml、l、个、份、瓶、袋、根、颗、盒、把、片、勺'
  )
  requireThat(qty <= 100000, '换算后的数量不能超过 100000')
  return { name, qty, unit }
}
export function parseIngredients(value: string): Ingredient[] {
  return value
    .split(/\n/)
    .filter((s) => s.trim())
    .map((s) => {
      const m = s.trim().match(/^(.+?)\s*(\d+(?:\.\d+)?)\s*([^\d\s]+)$/)
      requireThat(m, '食材请每行填写：名称 数量 单位，例如 鸡蛋 3 个')
      return normalizeIngredient({ name: m[1].trim(), qty: Number(m[2]), unit: m[3] })
    })
}
export function recipe(
  data: Record<string, unknown>,
  old: Partial<Dish>,
  actorId: string,
  env: Env
): Dish {
  requireThat(
    Array.isArray(data.ingredients) &&
      data.ingredients.length > 0 &&
      data.ingredients.length <= L.ingredients,
    '请填写 1–40 项食材及标准用量'
  )
  const ingredients = (data.ingredients as Ingredient[]).map(normalizeIngredient)
  const stepValues = data.steps ?? []
  requireThat(
    Array.isArray(stepValues) &&
      stepValues.length <= L.steps &&
      stepValues.every((step) => typeof step === 'string' && step.length <= L.stepLength),
    `做法最多 ${L.steps} 步，每步不超过 ${L.stepLength} 字`
  )
  const steps = (stepValues as string[]).map((step) => step.trim()).filter(Boolean)
  requireThat(!stepInputError(steps.join('\n')), stepInputError(steps.join('\n')) || '做法不正确')
  requireThat(
    !rangeInputError(data.minutes, 'minutes'),
    rangeInputError(data.minutes, 'minutes') || '时间不正确'
  )
  const minutes = amount(data.minutes, '制作时间')
  requireThat(minutes >= 1 && minutes <= L.minutes, '制作时间需为 1–300 分钟')
  const photo = typeof data.photo === 'string' ? data.photo : ''
  requireThat(photo.length <= 2200000, '图片过大，请压缩后再录入')
  requireThat(
    !photo ||
      /^(salad|bowl|soup|greens)$|^(https:\/\/|data:image\/(jpeg|png|webp);base64,|wxfile:\/\/|http:\/\/(tmp|usr)\/|spaces\/[\w-]+\/[\w-]+\/[\w.-]+\.(?:jpg|jpeg|png|webp)$)/.test(
        photo
      ),
    '图片来源不受支持'
  )
  return {
    id: old.id || env.id(),
    name: text(data.name, '菜名', L.name),
    category: text(data.category, '分类', L.category),
    photo,
    minutes,
    servings: servingsValue(data.servings),
    ingredients,
    steps,
    tags: strings(data.tags || []),
    allergens: strings(data.allergens || []),
    verified: data.verified === true,
    allergenReview: data.verified === true ? reviewedFoodNames({ ingredients }) : [],
    creatorId: old.creatorId || actorId,
    revision: (old.revision || 0) + 1,
  }
}
export function validDate(v: unknown): string {
  const value = text(v, '日期', 10)
  requireThat(
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      !Number.isNaN(Date.parse(value + 'T00:00:00Z')) &&
      new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value,
    '日期格式为 YYYY-MM-DD，且必须是真实日期'
  )
  return value
}
export function selectedIds(m: Meal): string[] {
  return [...new Set(Object.values(m.selections).flat())]
}
export function mealOf(s: Space, id: unknown): Meal {
  const m = s.meals.find((m) => m.id === id)
  requireThat(m, '找不到这次用餐活动')
  return m
}
export function canManageMeal(s: Space, actorId: string, m: Meal): boolean {
  return m.creatorId === actorId || memberOf(s, actorId).role !== 'member'
}
export function conflict(d: Dish, diners: Member[]): string {
  return constraintReason(d, diners)
}

export function execute(
  original: Space,
  actorId: string,
  action: string,
  data: Record<string, unknown>,
  env: Env
): Outcome {
  const s = copy(original)
  // Joining is the only command available before membership; an unexpired one-use invitation is mandatory.
  if (action === 'space.join') {
    requireThat(!s.members.some((m) => m.id === actorId), '你已在这个空间中')
    requireThat(s.members.length < 20, '空间最多支持 20 位成员')
    const invite = s.invites.find(
      (i) => i.token === data.token && i.expiresAt > env.now && i.remaining > 0
    )
    requireThat(invite, '邀请无效、已过期或已使用', 'FORBIDDEN')
    invite.remaining--
    s.members.push({
      id: actorId,
      name: text(data.name, '昵称', 16),
      role: 'member',
      preferences: [],
      allergies: [],
    })
    s.revision++
    return { space: s, result: actorId }
  }
  const actor = memberOf(s, actorId)
  const onceKey =
    ['dish.create', 'meal.create', 'meal.applyPlan', 'meal.repeat', 'dish.collect'].includes(
      action
    ) && data.requestId
      ? actorId + ':' + action + ':' + text(data.requestId, '操作标识', 100)
      : ''
  const fingerprint = onceKey ? stableJson(data) : ''
  if (onceKey && s.receipts[onceKey]) {
    const old = s.receipts[onceKey] as { fingerprint: string; result: unknown }
    requireThat(
      old.fingerprint === fingerprint,
      '同一操作标识的内容已经变化，请重新提交',
      'CONFLICT'
    )
    return { space: s, result: old.result }
  }
  let result: unknown = null
  switch (action) {
    case 'meal.applyPlan':
    case 'meal.repeat':
    case 'meal.selection.set':
    case 'meal.recipe.update':
    case 'dish.collect':
      result = applyMealCandidate(s, actorId, action, data, env)
      break
    case 'stock.add':
    case 'stock.addMany':
    case 'stock.update':
    case 'stock.adjust':
    case 'purchase.confirm':
    case 'meal.complete':
      result = applyInventory(s, actorId, action, data, env)
      break
    case 'draw.create': {
      const key = actorId + ':draw:' + text(data.requestId, '操作标识', 100)
      if (Object.prototype.hasOwnProperty.call(s.receipts, key))
        return { space: s, result: s.receipts[key] }
      const ids = strings(data.candidateIds)
      requireThat(ids.length > 0 && ids.length <= 20, '请选择 1–20 道候选菜品')
      const diners = data.mealId
        ? mealOf(s, data.mealId).diners
        : strings(data.diners || s.members.map((m) => m.id))
      requireThat(diners.length > 0, '请选择就餐成员')
      const people = data.mealId
        ? mealPeople(s, mealOf(s, data.mealId))
        : diners.map((id) => memberOf(s, id))
      ids.forEach((id) => {
        const d = s.dishes.find((d) => d.id === id && !d.archived)
        requireThat(d, '候选菜品已变化，请刷新后再转')
        requireThat(!conflict(d, people), conflict(d, people))
      })
      const weights = ids.map((id) =>
          data.weighted
            ? 1 + Object.values(s.wishes).filter((items) => items.includes(id)).length
            : 1
        ),
        total = weights.reduce((a, b) => a + b, 0),
        random = env.random()
      requireThat(random >= 0 && random < 1, '随机数来源无效')
      let point = random * total,
        index = 0
      while (index < weights.length - 1 && point >= weights[index]) {
        point -= weights[index]
        index++
      }
      const draw: Draw = {
        id: env.id(),
        candidateIds: ids,
        weights,
        dishId: ids[index],
        actorId,
        at: env.now,
        ...(data.mealId ? { mealId: String(data.mealId) } : {}),
      }
      s.draws.unshift(draw)
      s.receipts[key] = draw
      result = draw
      break
    }
    case 'meal.create': {
      const diners = strings(data.diners)
      requireThat(diners.length > 0 && diners.length <= 20, '请选择 1–20 位就餐成员')
      diners.forEach((id) => memberOf(s, id))
      const ids = strings(data.dishIds || [])
      requireThat(ids.length <= 20, '一餐最多选择 20 道菜')
      ids.forEach((id) => {
        const d = s.dishes.find((d) => d.id === id && !d.archived)
        requireThat(d, '菜品不存在或已归档')
        const why = conflict(
          d,
          s.members.filter((m) => diners.includes(m.id))
        )
        requireThat(!why, `${d.name}：${why}`)
      })
      const m: Meal = {
        id: env.id(),
        name: text(data.name, '餐次名称', 24),
        date: validDate(data.date),
        servings: servingsValue(data.servings ?? diners.length),
        diners,
        creatorId: actorId,
        status: 'collecting',
        selections: { [actorId]: ids },
        dishes: [],
        revision: 1,
      }
      s.meals.unshift(m)
      result = m.id
      break
    }
    case 'meal.choose': {
      const m = mealOf(s, data.mealId)
      requireThat(m.status === 'collecting', '当前餐次已经锁定，请先调整菜单')
      requireThat(m.diners.includes(actorId), '仅当餐就餐成员可以点菜', 'FORBIDDEN')
      const dishId = text(data.dishId, '菜品标识', 100)
      const ids = m.selections[actorId] || []
      if (data.selected === true) {
        const d = mealDish(s, m, dishId)
        requireThat(d, '菜品不存在或已归档')
        requireThat(!d.archived, '菜品已归档')
        const why = conflict(d, mealPeople(s, m))
        requireThat(!why, `${d.name}：${why}`)
        requireThat(selectedIds(m).length < 20 || selectedIds(m).includes(d.id), '一餐最多 20 道菜')
        m.selections[actorId] = [...new Set([...ids, d.id])]
      } else m.selections[actorId] = ids.filter((id) => id !== dishId)
      m.revision++
      break
    }
    case 'meal.update': {
      const m = mealOf(s, data.mealId)
      requireThat(canManageMeal(s, actorId, m), '只有发起人或管理员能调整餐次', 'FORBIDDEN')
      requireThat(m.status === 'collecting', '请先回到点菜状态')
      requireThat(m.revision === data.revision, '餐次已变化，请刷新后重试', 'CONFLICT')
      const diners = strings(data.diners)
      requireThat(diners.length > 0 && diners.length <= 20, '请选择 1–20 位就餐成员')
      diners.forEach((id) => memberOf(s, id))
      m.diners = diners
      m.servings = servingsValue(data.servings)
      m.name = text(data.name, '餐次名称', 24)
      m.date = validDate(data.date)
      if (data.avoids !== undefined) m.avoids = strings(data.avoids)
      m.selections = Object.fromEntries(
        Object.entries(m.selections).filter(([id]) => diners.includes(id))
      )
      m.revision++
      result = m.id
      break
    }
    case 'meal.chooseMany': {
      const m = mealOf(s, data.mealId)
      requireThat(m.status === 'collecting', '当前餐次已经锁定，请先调整菜单')
      requireThat(m.diners.includes(actorId), '仅当餐就餐成员可以点菜', 'FORBIDDEN')
      const ids = strings(data.dishIds)
      requireThat(ids.length > 0 && ids.length <= 20, '请选择 1–20 道菜')
      ids.forEach((id) => {
        const d = mealDish(s, m, id)
        requireThat(d, '菜品不存在或已归档')
        const why = conflict(d, mealPeople(s, m))
        requireThat(!why, `${d.name}：${why}`)
      })
      const merged = [...new Set([...(m.selections[actorId] || []), ...ids])]
      requireThat(new Set([...selectedIds(m), ...merged]).size <= 20, '一餐最多 20 道菜')
      m.selections[actorId] = merged
      m.revision++
      break
    }
    case 'meal.confirm': {
      const m = mealOf(s, data.mealId)
      requireThat(canManageMeal(s, actorId, m), '只有发起人或管理员能确认菜单', 'FORBIDDEN')
      requireThat(m.status === 'collecting', '请先回到点菜状态')
      requireThat(data.revision === m.revision, '其他成员刚更新了点菜，请刷新后再确认', 'CONFLICT')
      m.diners.forEach((id) => memberOf(s, id))
      const ids = data.dishIds === undefined ? selectedIds(m) : strings(data.dishIds)
      requireThat(ids.length > 0, '先选一道大家想吃的菜')
      requireThat(ids.length <= 20, '一餐最多 20 道菜')
      requireThat(m.diners.length > 0, '请先安排至少一位就餐成员')
      m.dishes = ids.map((id) => {
        const d = mealDish(s, m, id)
        requireThat(d, '有菜品已被归档，请调整选择')
        const why = conflict(d, mealPeople(s, m))
        requireThat(!why, `${d.name}：${why}`)
        return copy(d)
      })
      m.status = 'cooking'
      m.revision++
      break
    }
    case 'meal.reopen':
    case 'meal.cancel': {
      const m = mealOf(s, data.mealId)
      requireThat(canManageMeal(s, actorId, m), '只有发起人或管理员可以调整', 'FORBIDDEN')
      requireThat(m.status !== 'completed' && m.status !== 'cancelled', '这次用餐已结束')
      m.status = action === 'meal.cancel' ? 'cancelled' : 'collecting'
      if (action === 'meal.reopen') {
        m.diners = m.diners.filter((id) => s.members.some((member) => member.id === id))
        m.selections = Object.fromEntries(
          Object.entries(m.selections).filter(([id]) => m.diners.includes(id))
        )
        if (!m.diners.length) m.status = 'cancelled'
      }
      m.dishes = []
      m.revision++
      break
    }
    case 'meal.delete': {
      const m = mealOf(s, data.mealId)
      requireThat(canManageMeal(s, actorId, m), '只有发起人或管理员能删除记录', 'FORBIDDEN')
      requireThat(m.status === 'cancelled', '只能删除已取消的餐次')
      s.meals = s.meals.filter((item) => item.id !== m.id)
      break
    }
    case 'meal.pruneHistory': {
      manager(s, actorId)
      const before = validDate(data.before)
      const removed = s.meals.filter((m) => m.status === 'completed' && m.date < before)
      s.meals = s.meals.filter((m) => m.status !== 'completed' || m.date >= before)
      result = removed.length
      break
    }
    case 'dish.create': {
      requireThat(s.dishes.length < 500, '当前空间最多维护 500 道菜品')
      const d = recipe(data, {}, actorId, env)
      s.dishes.push(d)
      result = d.id
      break
    }
    case 'dish.update': {
      const i = s.dishes.findIndex((d) => d.id === data.id && !d.archived)
      requireThat(i >= 0, '菜品不存在或已归档')
      requireThat(
        s.dishes[i].revision === data.revision,
        '菜品已被其他成员修改，请刷新后重试',
        'CONFLICT'
      )
      s.dishes[i] = recipe(data, s.dishes[i], actorId, env)
      result = data.id
      break
    }
    case 'dish.archive': {
      const d = s.dishes.find((d) => d.id === data.id && !d.archived)
      requireThat(d, '菜品不存在')
      requireThat(d.revision === data.revision, '菜品已被修改，请刷新后重试', 'CONFLICT')
      d.archived = true
      d.revision++
      break
    }
    case 'dish.restore': {
      const d = s.dishes.find((dish) => dish.id === data.id && dish.archived)
      requireThat(d, '归档菜品不存在')
      requireThat(d.revision === data.revision, '菜品已被修改，请刷新后重试', 'CONFLICT')
      d.archived = false
      d.revision++
      result = d.id
      break
    }
    case 'wish.toggle':
    case 'wish.set': {
      requireThat(
        s.dishes.some((d) => d.id === data.id && !d.archived),
        '菜品不存在'
      )
      const ids = s.wishes[actorId] || []
      if (action === 'wish.set') requireThat(typeof data.selected === 'boolean', '请明确想吃状态')
      const selected = action === 'wish.set' ? data.selected : !ids.includes(String(data.id))
      s.wishes[actorId] = !selected
        ? ids.filter((id) => id !== data.id)
        : [...new Set([...ids, String(data.id)])]
      break
    }
    case 'space.rename':
      manager(s, actorId)
      s.name = text(data.name, '餐桌名称', 24)
      break
    case 'space.aiReview':
      manager(s, actorId)
      requireThat(typeof data.enabled === 'boolean', '请选择是否开启自动点评')
      s.aiReviewEnabled = data.enabled
      break
    case 'space.invite': {
      manager(s, actorId)
      const token = env.id()
      s.invites = s.invites.filter((i) => i.expiresAt > env.now && i.remaining > 0)
      s.invites.push({ token, expiresAt: env.now + 86400000, remaining: 1 })
      result = token
      break
    }
    case 'space.revokeInvites':
      manager(s, actorId)
      s.invites = []
      break
    case 'member.update': {
      const id = String(data.id || actorId),
        target = memberOf(s, id)
      if (id !== actorId) {
        requireThat(actor.role === 'owner', '只能修改自己的资料', 'FORBIDDEN')
        requireThat(data.role === 'admin' || data.role === 'member', '不能直接更改创建者身份')
        target.role = data.role
      } else {
        if (data.name !== undefined) target.name = text(data.name, '昵称', 16)
        if (data.preferences !== undefined) target.preferences = strings(data.preferences)
        if (data.allergies !== undefined) target.allergies = strings(data.allergies)
        if (data.avoids !== undefined) target.avoids = strings(data.avoids)
        target.constraints = memberConstraints(target)
      }
      break
    }
    case 'member.remove': {
      const id = text(data.id, '成员 ID')
      requireThat(id !== s.ownerId, '创建者需要先转移空间')
      requireThat(id === actorId || actor.role === 'owner', '只有创建者能移除其他成员', 'FORBIDDEN')
      memberOf(s, id)
      s.members = s.members.filter((m) => m.id !== id)
      delete s.wishes[id]
      for (const meal of s.meals.filter((m) => ['collecting', 'cooking'].includes(m.status))) {
        if (!meal.diners.includes(id) && !meal.selections[id]) continue
        meal.diners = meal.diners.filter((memberId) => memberId !== id)
        delete meal.selections[id]
        if (meal.status === 'collecting' && !meal.diners.length) meal.status = 'cancelled'
        meal.revision++
      }
      break
    }
    case 'space.compact': {
      manager(s, actorId)
      pruneSpace(s, env.now, COMPACT_RETENTION)
      result = { receipts: Object.keys(s.receipts).length, movements: s.movements.length }
      break
    }
    case 'space.transfer': {
      requireThat(actor.role === 'owner', '只有创建者能转移空间', 'FORBIDDEN')
      const next = memberOf(s, text(data.id, '成员 ID'))
      requireThat(next.id !== actorId, '请选择其他成员')
      next.role = 'owner'
      actor.role = 'admin'
      s.ownerId = next.id
      break
    }
    default:
      throw new DomainError('UNKNOWN_ACTION', '不支持的操作')
  }
  s.revision++
  if (onceKey) s.receipts[onceKey] = { fingerprint, result, createdAt: env.now }
  pruneSpace(s, env.now)
  return { space: s, result }
}
