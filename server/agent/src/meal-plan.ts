import type { AgentCard } from '../../lib/agent.js'
import type { AssistantInput } from '../../lib/assistant.js'
import type { Meal, Space } from '../../lib/index.js'
import type { AgentStore, ProposalRow } from './db'

interface PlannedDish {
  key: string
  id?: string
  name?: string
  reason?: string
  recipe?: Record<string, unknown>
}

interface SavedPlan {
  input: AssistantInput
  mealName?: string
  dishes: PlannedDish[]
}

export function readMealPlan(row: ProposalRow): SavedPlan | undefined {
  try {
    const plan = JSON.parse(row.planJson) as SavedPlan
    if (plan?.input?.kind === 'meal.plan' && Array.isArray(plan.dishes) && plan.dishes.length)
      return plan
  } catch {
    /* 已失效的方案可以重新搭配。 */
  }
}

export function findOpenMeal(space: Space, date: string, name: string): Meal | undefined {
  return space.meals.find(
    (meal) =>
      meal.date === date &&
      meal.name === name &&
      (meal.status === 'collecting' || meal.status === 'cooking')
  )
}

export function previousMealPlan(
  db: AgentStore,
  scope: { actorId: string; spaceId: string; conversationId: string },
  meal: Pick<Meal, 'date' | 'name'> & { id?: string }
) {
  for (const message of db.listMessages(scope.conversationId, 100).reverse()) {
    if (!message.cardJson) continue
    let card: AgentCard | null
    try {
      card = JSON.parse(message.cardJson) as AgentCard | null
    } catch {
      continue
    }
    if (card?.type !== 'plan' || !card.meal) continue
    const target = card.meal
    const matches = target.id
      ? target.id === meal.id
      : target.date === meal.date && target.name === meal.name
    if (!matches) continue
    const proposal = db.getProposal(card.proposalId, scope.spaceId, scope.actorId)
    if (proposal) {
      const plan = readMealPlan(proposal)
      if (plan) return plan
    }
  }
}
