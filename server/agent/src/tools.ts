import crypto from 'node:crypto'
import { tool } from '@openai/agents'
import type { Tool, RunContext } from '@openai/agents-core'
import { z } from 'zod'
import {
  conflict,
  day,
  mealDishes,
  mealOf,
  mealPeople,
  mealSlot,
  recipe,
  selectedIds,
  validDate,
} from '../../lib/index.js'
import { assistantContext, intentAvoids } from '../../lib/assistant.js'
import { stableJson } from '../../lib/commands.js'
import { foodName } from '../../lib/foods.js'
import { pantryItems } from '../../lib/pantry.js'
import { INPUT_LIMITS } from '../../lib/validation.js'
import type { Dish, Env, Meal, Space } from '../../lib/index.js'
import { SimpleRecipeSchema } from './agents'
import { failure, readSpace, runCommand } from './command'
import type { AgentStore } from './db'
import type { RunEventHub } from './events'
import { findOpenMeal, previousMealPlan, readMealPlan } from './meal-plan'
import { buildSnapshot } from './prompts'
import type { AgentCard, AppContext, SpaceStore, ToolResult, WeatherLike } from './types'

const requestText = (max: number) => z.string().trim().min(1).max(max)

export interface PlannerOutput {
  summary: string
  checks: string[]
  dishes: {
    id?: string
    name?: string
    reason?: string
    recipe?: Record<string, unknown>
  }[]
}

export interface ToolDeps {
  store: SpaceStore
  db: AgentStore
  hub: RunEventHub
  env: () => Env
  now: () => number
  weather?: WeatherLike
  planMeal(contextData: unknown, signal?: AbortSignal): Promise<PlannerOutput>
}

export interface ApprovalPreview {
  title: string
  detail: string
  confirmLabel: string
  cancelLabel: string
}

function emit(ctx: AppContext, deps: ToolDeps, card: AgentCard) {
  deps.hub.append(ctx.runId, 'card', { card }, deps.now())
  deps.db.addMessage({
    id: crypto.randomUUID(),
    conversationId: ctx.conversationId,
    role: 'assistant',
    text: '',
    cardJson: JSON.stringify(card),
    runId: ctx.runId,
    now: deps.now(),
  })
}

function callIdOf(details?: { toolCall?: { callId?: string } }) {
  return details?.toolCall?.callId || crypto.randomUUID()
}

function requestIdOf(ctx: AppContext, details?: { toolCall?: { callId?: string } }) {
  return (ctx.runId + ':' + callIdOf(details)).slice(0, 100)
}

function contextOf(context?: RunContext<any>) {
  if (!context?.context) throw new Error('缺少运行上下文')
  return context.context as AppContext
}

function nameOfDish(space: Space, id: string) {
  const direct = space.dishes.find((dish) => dish.id === id)
  if (direct) return direct.name
  for (const meal of space.meals)
    for (const dish of [...(meal.dishes || []), ...(meal.candidates || [])])
      if (dish.id === id) return dish.name
  return ''
}

function compactDish(dish: Dish) {
  return {
    id: dish.id,
    name: dish.name,
    category: dish.category,
    description: dish.description,
    steps: dish.steps,
    allergens: dish.allergens,
    ingredients: dish.ingredients.map((item) => item.name),
  }
}

function dishById(space: Space, id: string) {
  return space.dishes.find((dish) => dish.id === id && !dish.archived)
}

export function planContextHash(context: ReturnType<typeof assistantContext>) {
  // Other members can still choose dishes while a plan is being prepared.
  const { mealRevision, currentDishes, requirements, ...facts } = context
  return crypto.createHash('sha256').update(stableJson(facts)).digest('hex')
}

export function createTools(deps: ToolDeps): Tool<AppContext>[] {
  const homeContext = tool({
    name: 'get_home_context',
    description: '查看今天是否已有餐次、就餐人数和家中菜谱数量。',
    parameters: z.object({}),
    timeoutMs: 10000,
    async execute(_args, context) {
      const ctx = contextOf(context)
      const space = await readSpace(deps.store, ctx.actorId, ctx.spaceId)
      return {
        ok: true,
        data: buildSnapshot(space, deps.now(), undefined, ctx.mealId ?? ctx.snapshot.meal?.id),
      }
    },
  })

  const searchDishes = tool({
    name: 'search_dishes',
    description: '按菜名查找家中菜谱。返回菜品 ID、名称、分类、描述和做法。',
    parameters: z.object({
      query: z.string().trim().max(40).optional(),
      limit: z.number().int().min(1).max(30).optional(),
    }),
    timeoutMs: 10000,
    async execute(args, context) {
      const ctx = contextOf(context)
      try {
        const space = await readSpace(deps.store, ctx.actorId, ctx.spaceId)
        const query = args.query?.toLowerCase() || ''
        const dishes = space.dishes
          .filter((dish) => !dish.archived)
          .filter((dish) => !query || dish.name.toLowerCase().includes(query))
          .slice(0, args.limit || 20)
          .map(compactDish)
        return { ok: true, data: { dishes } }
      } catch (error) {
        return failure(error)
      }
    },
  })

  const getInventory = tool({
    name: 'get_inventory',
    description: '查家里有哪些食材。默认只看家里有的，想查已用完的可传 present: false。',
    parameters: z.object({
      query: z.string().trim().max(40).optional(),
      present: z.boolean().optional(),
    }),
    timeoutMs: 10000,
    async execute(args, context) {
      const ctx = contextOf(context)
      try {
        const space = await readSpace(deps.store, ctx.actorId, ctx.spaceId)
        const items = pantryItems(space, deps.now()).filter(
          (item) =>
            item.present === (args.present ?? true) &&
            (!args.query || item.name.includes(foodName(args.query)))
        )
        emit(ctx, deps, {
          type: 'inventory',
          title: args.present === false ? '已用完的食材' : '家里有的食材',
          items,
        })
        return { ok: true, data: { items } }
      } catch (error) {
        return failure(error)
      }
    },
  })

  const getMeal = tool({
    name: 'get_meal',
    description: '查看这顿饭的状态、成员、菜单和本餐偏好。指定日期或餐名时按该餐次查找。',
    parameters: z.object({
      mealId: z.string().max(100).optional(),
      date: z.string().length(10).optional(),
      mealName: requestText(24).optional(),
    }),
    timeoutMs: 10000,
    async execute(args, context) {
      const ctx = contextOf(context)
      try {
        const space = await readSpace(deps.store, ctx.actorId, ctx.spaceId)
        const now = deps.now()
        const id =
          args.mealId ||
          (!args.date && !args.mealName ? (ctx.mealId ?? ctx.snapshot.meal?.id) : undefined)
        const meal = id
          ? mealOf(space, id)
          : findOpenMeal(space, validDate(args.date || day(now)), args.mealName || mealSlot(now))
        if (!meal) return { ok: false, code: 'NO_MEAL', message: '还没有安排这顿饭' }
        return {
          ok: true,
          data: {
            id: meal.id,
            name: meal.name,
            date: meal.date,
            status: meal.status,
            revision: meal.revision,
            servings: meal.servings,
            preference: meal.preference,
            diners: meal.diners.map((id) => space.members.find((m) => m.id === id)?.name || id),
            selections: Object.fromEntries(
              Object.entries(meal.selections).map(([id, ids]) => [
                space.members.find((m) => m.id === id)?.name || id,
                (ids || []).map((dishId) => nameOfDish(space, dishId) || dishId),
              ])
            ),
            dishes: (meal.status === 'cooking' ? meal.dishes : mealDishes(space, meal)).map(
              (dish) => ({ id: dish.id, name: dish.name })
            ),
            avoids: meal.avoids || [],
            allergies: meal.allergies || [],
          },
        }
      } catch (error) {
        return failure(error)
      }
    },
  })

  const getRecentMeals = tool({
    name: 'get_recent_meals',
    description: '查看最近完成的用餐记录，返回日期、名称和菜品名。用户问“上周吃了什么”时用。',
    parameters: z.object({ limit: z.number().int().min(1).max(20).optional() }),
    timeoutMs: 10000,
    async execute(args, context) {
      const ctx = contextOf(context)
      try {
        const space = await readSpace(deps.store, ctx.actorId, ctx.spaceId)
        const meals = space.meals
          .filter((meal) => meal.status === 'completed')
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, args.limit || 8)
          .map((meal) => ({
            date: meal.date,
            name: meal.name,
            dishes: (meal.dishes || []).map((dish) => dish.name),
          }))
        return { ok: true, data: { meals } }
      } catch (error) {
        return failure(error)
      }
    },
  })

  const createMeal = tool({
    name: 'create_meal',
    description:
      '为今天或某天创建一顿饭。默认使用全部家庭成员、按人数份。创建后再用 set_meal_selection 加菜。',
    parameters: z.object({
      name: z.string().trim().max(24).optional(),
      date: z.string().max(10).optional(),
      servings: z.number().int().min(1).max(20).optional(),
    }),
    timeoutMs: 15000,
    async execute(args, context, details) {
      const ctx = contextOf(context)
      try {
        const space = await readSpace(deps.store, ctx.actorId, ctx.spaceId),
          diners = space.members.map((member) => member.id),
          out = await runCommand(deps.store, deps.env(), ctx.actorId, ctx.spaceId, 'meal.open', {
            name: args.name || mealSlot(deps.now()),
            date: args.date || day(deps.now()),
            diners,
            servings: args.servings || Math.max(1, diners.length),
            dishIds: [],
            requestId: requestIdOf(ctx, details),
          })
        const mealId = String(out.result)
        emit(ctx, deps, {
          type: 'receipt',
          title: '餐次安排好了',
          lines: [args.name || mealSlot(deps.now())],
        })
        return { ok: true, data: { mealId } }
      } catch (error) {
        return failure(error)
      }
    },
  })

  const setMealSelection = tool({
    name: 'set_meal_selection',
    description:
      '把菜加入或移出当前用户在这顿饭里的选择。selected 为 false 时移除；默认加入。只影响当前用户。',
    parameters: z.object({
      mealId: z.string().max(100),
      dishIds: z.array(z.string().max(100)).min(1).max(20),
      selected: z.boolean().optional(),
    }),
    timeoutMs: 15000,
    async execute(args, context) {
      const ctx = contextOf(context)
      try {
        const space = await readSpace(deps.store, ctx.actorId, ctx.spaceId),
          meal = mealOf(space, args.mealId)
        const selected = args.selected !== false,
          names = args.dishIds.map((id) => nameOfDish(space, id) || id)
        for (const dishId of args.dishIds) {
          if (selected)
            await runCommand(deps.store, deps.env(), ctx.actorId, ctx.spaceId, 'meal.chooseMany', {
              mealId: meal.id,
              dishIds: args.dishIds,
            })
          else
            await runCommand(deps.store, deps.env(), ctx.actorId, ctx.spaceId, 'meal.choose', {
              mealId: meal.id,
              dishId,
              selected: false,
            })
          if (selected) break
        }
        emit(ctx, deps, {
          type: 'receipt',
          title: selected ? '加进这顿饭了' : '从这顿饭拿掉了',
          lines: [names.join('、')],
          ...(selected
            ? { undo: { kind: 'meal.selection.remove', mealId: meal.id, dishIds: args.dishIds } }
            : {}),
        })
        return { ok: true, data: { mealId: meal.id, dishIds: args.dishIds, selected } }
      } catch (error) {
        return failure(error)
      }
    },
  })

  const preparePantry = tool({
    name: 'prepare_pantry',
    description:
      '起草食材状态修改。记下买到或找到的食材时 present 为 true，明确说用完时为 false。卡片确认后才保存。',
    parameters: z.object({ names: z.array(requestText(24)).min(1).max(40), present: z.boolean() }),
    async execute(args, context, details) {
      const ctx = contextOf(context)
      const names = [...new Set(args.names.map(foodName))]
      emit(ctx, deps, {
        type: 'stockDraft',
        draftId: requestIdOf(ctx, details),
        title: args.present ? '这些食材家里有' : '这些食材用完了',
        items: names.map((name) => ({ name })),
        present: args.present,
        checks: [],
      })
      return { ok: true, data: { pendingUserSave: true, names } }
    },
  })

  const draftRecipe = tool({
    name: 'draft_recipe',
    description:
      '把菜名、类别、一句话描述和 3–5 个做法步骤做成可编辑的草稿卡。用户保存后才进入家里菜谱。',
    parameters: SimpleRecipeSchema,
    async execute(recipe, context, details) {
      const ctx = contextOf(context)
      emit(ctx, deps, {
        type: 'recipeDraft',
        draftId: requestIdOf(ctx, details),
        title: '菜谱草稿',
        recipe,
        checks: [],
      })
      return { ok: true, data: { pendingUserSave: true, name: recipe.name } }
    },
  })

  const planMeal = tool({
    name: 'plan_meal',
    description:
      '按本餐偏好搭配或调整上一份方案。说明具体餐次时传日期和餐名，调整上一份建议时传 previousProposalId。用户采用方案后才写入菜单。',
    parameters: z.object({
      mealId: z.string().max(100).optional(),
      mealName: requestText(24).optional(),
      date: z.string().length(10).optional(),
      previousProposalId: z.string().max(100).optional(),
      text: requestText(2000),
      preference: z.string().trim().max(INPUT_LIMITS.mealPreference).optional(),
      servings: z.number().int().min(1).max(20).optional(),
      maxMinutes: z.number().int().min(1).max(300).optional(),
      avoids: z.array(z.string().max(24)).max(40).optional(),
      allergies: z.array(z.string().max(24)).max(40).optional(),
    }),
    timeoutMs: 90000,
    async execute(args, context, details) {
      const ctx = contextOf(context)
      try {
        const space = await readSpace(deps.store, ctx.actorId, ctx.spaceId)
        const now = deps.now()
        const referenceId = ctx.previousProposalId || args.previousProposalId
        const row = referenceId ? deps.db.getProposal(referenceId, ctx.spaceId, ctx.actorId) : null
        const reference = row ? readMealPlan(row) : undefined
        if (ctx.previousProposalId && !reference)
          return {
            ok: false,
            code: 'CONFLICT',
            message: '找不到上一份搭配，可以重新说这顿想怎么吃',
          }

        const explicitMeal = args.mealId || args.date || args.mealName
        const followUp = ctx.previousProposalId || !explicitMeal ? reference : undefined
        const mealId = followUp
          ? followUp.input.mealId
          : args.mealId || (!explicitMeal ? (ctx.mealId ?? ctx.snapshot.meal?.id) : undefined)
        const referenceDate = row ? reference?.input.date || day(row.createdAt) : undefined
        const date = validDate((followUp ? referenceDate : args.date) || day(now))
        const name = followUp
          ? followUp.input.mealName || followUp.mealName || mealSlot(now)
          : args.mealName || mealSlot(now)
        const meal = mealId ? mealOf(space, mealId) : findOpenMeal(space, date, name)
        if ((meal?.date || date) < day(now) || (meal && meal.status !== 'collecting'))
          return {
            ok: false,
            code: 'CONFLICT',
            message:
              meal?.status === 'cooking'
                ? '这顿饭的菜单已定好，要改菜可以先回菜单重新点菜'
                : '这顿饭已经结束，可以说说要搭配哪一餐',
          }

        const target = meal || { date, name }
        const referenceMatches = reference?.input.mealId
          ? reference.input.mealId === meal?.id
          : reference?.input.date === target.date && reference?.input.mealName === target.name
        const previous =
          followUp ||
          (referenceMatches ? reference : undefined) ||
          previousMealPlan(deps.db, ctx, target)
        const diners = meal?.diners ?? space.members.map((member) => member.id)
        const changes: typeof args = ctx.previousProposalId
          ? { text: '沿用本餐偏好，换一批菜' }
          : args
        const preference = changes.preference ?? previous?.input.mealPreference ?? meal?.preference
        const input = {
          kind: 'meal.plan' as const,
          mealId: meal?.id,
          mealName: target.name,
          date: target.date,
          text: changes.text,
          mealPreference: preference,
          diners,
          servings: changes.servings ?? previous?.input.servings,
          maxMinutes: changes.maxMinutes ?? previous?.input.maxMinutes ?? 300,
          usePantry: true,
          avoids: [
            ...new Set([
              ...(meal?.avoids || []),
              ...(changes.avoids ?? previous?.input.avoids ?? []),
              ...intentAvoids(changes.text),
            ]),
          ],
          allergies: [
            ...new Set([
              ...(meal?.allergies || []),
              ...(changes.allergies ?? previous?.input.allergies ?? []),
            ]),
          ],
        }
        const contextData = assistantContext(space, ctx.actorId, input, now)
        const output = await deps.planMeal(
          {
            ...contextData,
            ...(previous ? { previousPlan: previous.dishes } : {}),
            ...(previous?.input.mealPreference && changes.preference
              ? { previousPreference: previous.input.mealPreference }
              : {}),
          },
          details?.signal
        )
        const people = mealPeople(space, {
          diners,
          avoids: input.avoids,
          allergies: input.allergies,
        })
        const seen = new Set<string>()
        const dishes = output.dishes.flatMap((dish, index) => {
          const existing = dish.id ? dishById(space, dish.id) : undefined
          if (dish.id ? !existing : !dish.recipe) return []
          const candidate =
            existing ||
            recipe(
              { ...dish.recipe, category: dish.recipe?.category || '其他', simple: true },
              {},
              ctx.actorId,
              deps.env()
            )
          if (seen.has(candidate.name) || conflict(candidate, people, space.dietOptions)) return []
          seen.add(candidate.name)
          return [
            {
              key: existing?.id || 'new-' + index,
              id: existing?.id,
              name: candidate.name,
              reason: dish.reason,
              recipe: existing ? undefined : dish.recipe,
            },
          ]
        })
        if (!dishes.length)
          return {
            ok: false,
            code: 'AI_FORMAT',
            message: '这次没找到符合要求的菜，可以补充想用的食材',
          }
        const proposalId = crypto.randomUUID(),
          contextHash = planContextHash(contextData)
        deps.db.createProposal({
          id: proposalId,
          spaceId: ctx.spaceId,
          actorId: ctx.actorId,
          mealId: meal?.id || null,
          contextHash,
          planJson: JSON.stringify({ input, dishes, mealName: target.name }),
          now,
          expiresAt: now + 2 * 3600000,
        })
        const card = {
          type: 'plan' as const,
          proposalId,
          title: output.summary || '这样搭一桌',
          meal: {
            id: meal?.id,
            name: target.name,
            date: target.date,
            servings: contextData.servings,
            preference,
          },
          dishes: dishes.map((dish) => ({
            id: dish.key,
            name: dish.name,
            reason: dish.reason,
            ...(dish.recipe ? { recipe: true } : {}),
          })),
          checks: output.checks || [],
        }
        emit(ctx, deps, card)
        return {
          ok: true,
          data: { proposalId, meal: card.meal, summary: output.summary, dishes: card.dishes },
        }
      } catch (error) {
        return failure(error)
      }
    },
  })

  const completeMeal = tool({
    name: 'complete_meal',
    description: '把一顿菜单已定的饭记成吃过了。用户从确认卡确认后保存到用餐记录。',
    parameters: z.object({ mealId: z.string().max(100) }),
    timeoutMs: 15000,
    needsApproval: true,
    async execute(args, context) {
      const ctx = contextOf(context)
      try {
        const space = await readSpace(deps.store, ctx.actorId, ctx.spaceId)
        const meal = mealOf(space, args.mealId)
        await runCommand(deps.store, deps.env(), ctx.actorId, ctx.spaceId, 'meal.complete', {
          mealId: meal.id,
          revision: meal.revision,
        })
        emit(ctx, deps, { type: 'receipt', title: '这顿饭记下了', lines: [meal.name] })
        return { ok: true, data: { mealId: meal.id } }
      } catch (error) {
        return failure(error)
      }
    },
  })

  const deleteDish = tool({
    name: 'delete_dish',
    description:
      '删除一道家中菜谱，会同时移出当前选菜和想吃。必须先让用户确认影响范围，不能跳过确认。',
    parameters: z.object({ dishId: z.string().max(100) }),
    timeoutMs: 15000,
    needsApproval: true,
    async execute(args, context, details) {
      const ctx = contextOf(context)
      try {
        const space = await readSpace(deps.store, ctx.actorId, ctx.spaceId),
          dish = dishById(space, args.dishId)
        if (!dish) return { ok: false, code: 'NOT_FOUND', message: '这道菜不存在或已删除' }
        await runCommand(deps.store, deps.env(), ctx.actorId, ctx.spaceId, 'dish.delete', {
          id: dish.id,
          revision: dish.revision,
          requestId: requestIdOf(ctx, details),
        })
        emit(ctx, deps, { type: 'receipt', title: '菜谱删掉了', lines: [dish.name] })
        return { ok: true, data: { dishId: dish.id } }
      } catch (error) {
        return failure(error)
      }
    },
  })

  const deleteHistory = tool({
    name: 'delete_history',
    description: '清理已完成的用餐记录，不会调整库存。必须先让用户确认要删多少条。',
    parameters: z.object({ before: z.string().max(10).optional() }),
    timeoutMs: 15000,
    needsApproval: true,
    async execute(args, context, details) {
      const ctx = contextOf(context)
      try {
        const space = await readSpace(deps.store, ctx.actorId, ctx.spaceId),
          before = args.before || '9999-12-31'
        const out = await runCommand(
          deps.store,
          deps.env(),
          ctx.actorId,
          ctx.spaceId,
          'meal.pruneHistory',
          { before, requestId: requestIdOf(ctx, details) }
        )
        emit(ctx, deps, {
          type: 'receipt',
          title: '记录清理好了',
          lines: [`删掉 ${Number(out.result) || 0} 条`],
        })
        return { ok: true, data: { removed: Number(out.result) || 0 } }
      } catch (error) {
        return failure(error)
      }
    },
  })

  return [
    homeContext,
    searchDishes,
    getInventory,
    getMeal,
    getRecentMeals,
    createMeal,
    setMealSelection,
    preparePantry,
    draftRecipe,
    planMeal,
    completeMeal,
    deleteDish,
    deleteHistory,
  ] as Tool<AppContext>[]
}

export async function previewApproval(
  name: string,
  args: Record<string, unknown>,
  ctx: AppContext,
  deps: Pick<ToolDeps, 'store' | 'now'>
): Promise<ApprovalPreview> {
  const space = await readSpace(deps.store, ctx.actorId, ctx.spaceId)
  if (name === 'complete_meal') {
    const meal = mealOf(space, String(args.mealId || ''))
    return {
      title: '把这顿饭记下来？',
      detail: meal.name + ' · ' + meal.dishes.map((dish) => dish.name).join('、'),
      confirmLabel: '吃过了',
      cancelLabel: '先不记',
    }
  }
  if (name === 'delete_dish') {
    const dish = dishById(space, String(args.dishId || ''))
    const mealRefs = space.meals.filter((meal) =>
      meal.status === 'collecting' ? selectedIds(meal).includes(dish?.id || '') : false
    ).length
    const wishRefs = Object.values(space.wishes).filter((ids) =>
      ids.includes(dish?.id || '')
    ).length
    return {
      title: '删掉这道菜？',
      detail: `${dish?.name || '这道菜'} 会从家中菜谱删除${
        mealRefs ? `，并从 ${mealRefs} 顿还没确认的餐次里移除` : ''
      }${wishRefs ? `，${wishRefs} 位家人的想吃也会清掉` : ''}。已确认的餐次和历史会保留。`,
      confirmLabel: '删除这道菜',
      cancelLabel: '先留着',
    }
  }
  if (name === 'delete_history') {
    const before = String(args.before || '9999-12-31'),
      count = space.meals.filter((meal) => meal.status === 'completed' && meal.date < before).length
    return {
      title: '清理用餐记录？',
      detail: `会删掉 ${count} 条已完成的记录，库存不会变。`,
      confirmLabel: '清理记录',
      cancelLabel: '先留着',
    }
  }
  return {
    title: '确认这个操作？',
    detail: '这一步会修改共享餐桌的数据。',
    confirmLabel: '确认',
    cancelLabel: '先不做',
  }
}
