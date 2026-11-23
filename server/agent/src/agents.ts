import { Agent } from '@openai/agents'
import type { Model, Tool } from '@openai/agents-core'
import { z } from 'zod'
import { conciergeInstructions } from './prompts'
import type { AppContext } from './types'

export const SimpleRecipeSchema = z.object({
  name: z.string().trim().min(1).max(24),
  category: z.string().trim().min(1).max(12).optional(),
  description: z.string().trim().min(1).max(160),
  steps: z.array(z.string().trim().min(1).max(160)).min(3).max(5),
})

export const PlanSchema = z.object({
  summary: z.string().trim().max(160).nullish(),
  checks: z.array(z.string().trim().max(160)).max(6).nullish(),
  dishes: z
    .array(
      z.object({
        id: z.string().max(100).nullish(),
        name: z.string().trim().max(24).nullish(),
        reason: z.string().trim().max(100).nullish(),
        recipe: z
          .object({
            name: z.string().nullish(),
            category: z.string().nullish(),
            description: z.string().nullish(),
            steps: z.array(z.string()).nullish(),
          })
          .nullish(),
      })
    )
    .min(1)
    .max(8),
})

export const PhotoSchema = z.object({
  summary: z.string().trim().max(160).default('看看这些对不对'),
  checks: z.array(z.string().trim().max(160)).max(6).default([]),
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(24),
      })
    )
    .max(40),
})

export type PlanOutput = z.infer<typeof PlanSchema>
export type PhotoOutput = z.infer<typeof PhotoSchema>
export const RecipePhotoSchema = z.object({
  recipe: SimpleRecipeSchema,
  checks: z.array(z.string().trim().max(160)).max(6).default([]),
})
export type RecipePhotoOutput = z.infer<typeof RecipePhotoSchema>

export interface AgentModels {
  concierge: Model | string
  planner: Model | string
  photo: Model | string
}

function settings(long: boolean) {
  return {
    temperature: long ? 0.4 : 0.3,
    maxTokens: long ? 3000 : 1600,
    timeoutMs: long ? 90000 : 45000,
    parallelToolCalls: true,
    providerData: { enable_thinking: false },
  }
}

export function createAgents(models: AgentModels, tools: Tool<AppContext>[]) {
  const concierge = new Agent({
    name: '小桃',
    model: models.concierge,
    instructions: conciergeInstructions,
    tools,
    modelSettings: settings(false),
  })

  return { concierge }
}
