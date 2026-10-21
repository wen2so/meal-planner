import type { Space } from '../domain'

export interface Session {
  schema: 1
  actorId: string
  activeSpaceId: string
  spaces: Space[]
}
