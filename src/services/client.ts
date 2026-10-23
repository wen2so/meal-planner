import type { Session } from './session'
import type { Space, Outcome } from '../domain'
import type { RecognitionDraft } from './context'
import type { ReviewInput, MealReview } from '../domain/meal-review'
import type { AssistantInput, AssistantTask } from '../domain/assistant'

export interface PlannerClient {
  ready(): Promise<void>
  read(): Promise<Session>
  snapshot(): Session
  run(action: string, data?: Record<string, unknown>): Outcome | Promise<Outcome>
  create(name: string, nickname: string): Space | Promise<Space>
  switchSpace(id: string): void | Promise<void>
  join(spaceId: string, token: string, name: string): void | Promise<void>
  inviteInfo(spaceId: string, token: string): Promise<{ spaceName: string; expiresAt: number }>
  reviewMeal(input: ReviewInput, start?: boolean): Promise<MealReview>
  startAssistantTask(input: AssistantInput): Promise<AssistantTask>
  getAssistantTask(id: string): Promise<AssistantTask>
  recognize(
    kind: RecognitionDraft['kind'],
    photo: string,
    requestId: string
  ): Promise<RecognitionDraft>
}
