import { execute, memberOf } from '../../lib/index.js'
import type { Env, Space } from '../../lib/index.js'
import type { SpaceStore, ToolResult } from './types'

/** 与 handler 相同的写入路径：成员校验、领域规则、空间容量检查都在这里。 */
export async function runCommand(
  store: SpaceStore,
  env: Env,
  actorId: string,
  spaceId: string,
  command: string,
  data: Record<string, unknown>
) {
  return store.update(spaceId, (space: Space) => {
    memberOf(space, actorId)
    const result = execute(space, actorId, command, data, env)
    if (Buffer.byteLength(JSON.stringify(result.space), 'utf8') >= 900000)
      throw new Error('餐桌内容较多，请先整理历史记录')
    return result
  })
}

export async function readSpace(store: SpaceStore, actorId: string, spaceId: string) {
  const space = await store.get(spaceId)
  memberOf(space, actorId)
  return space
}

export function failure(error: unknown): ToolResult {
  const value = error as { code?: string; message?: string }
  const code = typeof value?.code === 'string' && value.code ? value.code : 'ERROR'
  const message =
    typeof value?.message === 'string' && value.message ? value.message : '这次没做成，请再试一次'
  return { ok: false, code, message }
}
