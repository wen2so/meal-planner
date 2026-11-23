import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Model } from '@openai/agents-core'
import type { Env, Space } from '../../lib/index.js'

export type { AgentCard } from '../../lib/agent.js'

export interface SpaceSnapshot {
  spaceName: string
  today: string
  members: string[]
  meal: {
    id: string
    name: string
    date: string
    status: string
    diners: number
    servings: number
    revision: number
    preference?: string
  } | null
  dishCount: number
  pantryCount: number
  weather?: string
}

export interface AppContext {
  actorId: string
  spaceId: string
  conversationId: string
  runId: string
  mealId?: string
  snapshot: SpaceSnapshot
  previousProposalId?: string
}

export type ToolResult = { ok: true; data: unknown } | { ok: false; code: string; message: string }

export interface SpaceStore {
  get(id: string): Promise<Space>
  update<T>(id: string, change: (space: Space) => T): Promise<T>
  list(actorId: string): Promise<Space[]>
}

export interface StorageLike {
  read(file: string): Promise<Buffer>
}

export interface WeatherLike {
  lookup(input: Record<string, unknown>): Promise<unknown>
}

export interface RuntimeModels {
  concierge?: Model | string
  planner?: Model | string
  photo?: Model | string
}

export interface RuntimeOptions {
  store: SpaceStore
  storage: StorageLike
  weather?: WeatherLike
  env: Record<string, string | undefined>
  makeEnv: () => Env
  dataDir: string
  now?: () => number
  models?: RuntimeModels
}

export interface AgentRuntime {
  enabled: boolean
  handle(
    action: string,
    body: Record<string, unknown>,
    actorId: string
  ): Promise<Record<string, unknown>>
  stream(req: IncomingMessage, res: ServerResponse, url: URL, actorId: string): Promise<void>
  waitForIdle(): Promise<void>
  close(): void
}

export interface RunUsage {
  requests: number
  inputTokens: number
  outputTokens: number
  totalTokens: number
}
