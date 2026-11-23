import type { Session } from './session'
import type { Space, Outcome } from '../domain'
import type { ReviewInput, MealReview } from '../domain/meal-review'
import type { AssistantInput, AssistantTask } from '../domain/assistant'
import type {
  AgentCard,
  AgentConversation,
  AgentConversationDetail,
  AgentRun,
  AgentRunInput,
  AgentStartResult,
  AgentStreamHandlers,
} from '../domain/agent'

export interface PlannerClient {
  ready(): Promise<void>
  read(): Promise<Session>
  snapshot(): Session
  run(action: string, data?: Record<string, unknown>): Outcome | Promise<Outcome>
  create(name: string, nickname: string): Space | Promise<Space>
  switchSpace(id: string): void | Promise<void>
  revision(spaceId: string): Promise<{ revision: number; inventoryRevision: number }>
  join(spaceId: string, token: string, name: string): void | Promise<void>
  inviteInfo(spaceId: string, token: string): Promise<{ spaceName: string; expiresAt: number }>
  reviewMeal(input: ReviewInput, start?: boolean): Promise<MealReview>
  startAssistantTask(input: AssistantInput): Promise<AssistantTask>
  getAssistantTask(id: string): Promise<AssistantTask>
  listAgentConversations(): Promise<AgentConversation[]>
  getAgentConversation(id: string): Promise<AgentConversationDetail>
  startAgentRun(input: AgentRunInput): Promise<AgentStartResult>
  getAgentRun(id: string): Promise<AgentRun>
  quickAgent(action: string, conversationId?: string): Promise<{ card: AgentCard }>
  decideAgentApproval(
    runId: string,
    approvalId: string,
    decisions: Record<string, boolean>
  ): Promise<AgentRun>
  cancelAgentRun(id: string): Promise<AgentRun>
  applyAgentProposal(proposalId: string, dishIds: string[]): Promise<Outcome>
  startAgentIntake(input: {
    conversationId?: string
    photo: string
    photoKind?: 'stock' | 'recipe'
    text?: string
    clientRequestId: string
    newConversation?: boolean
  }): Promise<AgentStartResult>
  openAgentEventStream(
    runId: string,
    afterSeq: number,
    handlers: AgentStreamHandlers
  ): Promise<() => void>
}
