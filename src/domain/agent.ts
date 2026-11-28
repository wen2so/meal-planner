/** 做饭助手的会话、运行与事件类型；保持纯类型，不依赖 Taro 或 Node。 */
export type AgentRunStatus =
  | 'running'
  | 'waiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'interrupted'

export interface AgentCardBase {
  title?: string
}

export type AgentCard =
  | { type: 'context'; title: string; lines: string[]; mealId?: string }
  | {
      type: 'inventory'
      title: string
      items: { name: string }[]
    }
  | {
      type: 'shortages'
      title: string
      items: { name: string; qty: number; unit: string }[]
      mealId?: string
    }
  | {
      type: 'plan'
      proposalId: string
      title: string
      meal?: { id?: string; name: string; date: string; servings: number; preference?: string }
      appliedMealId?: string
      dishes: { id: string; name: string; reason?: string; minutes?: number; recipe?: boolean }[]
      minutes?: number
      checks: string[]
    }
  | {
      type: 'stockDraft'
      draftId: string
      title: string
      items: { name: string }[]
      present?: boolean
      checks: string[]
    }
  | {
      type: 'recipeDraft'
      draftId: string
      title: string
      recipe: {
        name: string
        category?: string
        description: string
        steps: string[]
        photo?: string
      }
      checks: string[]
    }
  | {
      type: 'receipt'
      title: string
      lines: string[]
      undo?: { kind: 'meal.selection.remove'; mealId: string; dishIds: string[] }
    }
  | {
      type: 'approval'
      approvalId: string
      items: { decisionId: string; title: string; detail: string }[]
      confirmLabel: string
      cancelLabel: string
      expiresAt: number
    }
  | { type: 'error'; title: string; message: string; retryable: boolean }

export interface AgentConversation {
  id: string
  title: string
  updatedAt: number
  preview?: string
}

export interface AgentMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  text?: string
  card?: AgentCard
  runId?: string
  createdAt: number
}

export interface AgentToolCall {
  id: string
  tool: string
  title: string
  phase: 'start' | 'done'
}

export interface AgentApproval {
  id: string
  items: { decisionId: string; title: string; detail: string }[]
  confirmLabel: string
  cancelLabel: string
  expiresAt: number
}

export interface AgentRun {
  id: string
  conversationId: string
  status: AgentRunStatus
  text?: string
  cards: AgentCard[]
  approvals: AgentApproval[]
  error?: { code: string; message: string; retryable?: boolean }
  createdAt: number
  updatedAt: number
}

export interface AgentStartResult {
  run: AgentRun
  conversation: AgentConversation
}

export interface AgentConversationDetail {
  conversation: AgentConversation
  messages: AgentMessage[]
  run?: AgentRun
}

export interface AgentWeather {
  city?: string
  temperature?: number
  code?: number
}

export interface AgentRunInput {
  conversationId?: string
  text?: string
  photo?: string
  clientRequestId: string
  newConversation?: boolean
  mealId?: string
  previousProposalId?: string
  weather?: AgentWeather
}

export type AgentEventType =
  | 'run.started'
  | 'step'
  | 'token'
  | 'card'
  | 'approval'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'snapshot'
  | 'heartbeat'

export interface AgentEvent {
  seq: number
  type: AgentEventType
  data: unknown
}

export interface AgentStreamHandlers {
  onEvent(event: AgentEvent): void
  onError?(error: Error): void
  onClose?(): void
}
