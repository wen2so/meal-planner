import type { Session } from './local'
import type { Space, Outcome } from '../domain'
import type { RecognitionDraft } from './context'

export interface PlannerClient {
  readonly mode: 'local' | 'remote'
  ready(): Promise<void>
  read(): Promise<Session>
  snapshot(): Session
  run(action: string, data?: Record<string, unknown>): Outcome | Promise<Outcome>
  create(name: string, nickname: string): Space | Promise<Space>
  switchSpace(id: string): void | Promise<void>
  switchActor(id: string): void
  join(spaceId: string, token: string, name: string): void | Promise<void>
  recognize(
    kind: RecognitionDraft['kind'],
    photo: string,
    requestId: string
  ): Promise<RecognitionDraft>
}
