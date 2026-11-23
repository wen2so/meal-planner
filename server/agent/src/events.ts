import { AgentStore } from './db'
import type { RunEventRow } from './db'

export type RunEventListener = (event: RunEventRow) => void

/**
 * 运行事件分发：事件先写库，再同步通知当前订阅者；订阅者出错不影响落库和其他订阅者。
 */
export class RunEventHub {
  private readonly store: AgentStore
  private readonly listeners = new Map<string, Set<RunEventListener>>()

  constructor(store: AgentStore) {
    this.store = store
  }

  append(runId: string, type: string, payload: unknown, now: number): RunEventRow {
    const payloadJson = JSON.stringify(payload)
    const event = this.store.appendEvent(runId, type, payloadJson ?? 'null', now)
    const listeners = this.listeners.get(runId)
    if (listeners) {
      for (const listener of [...listeners]) {
        try {
          listener(event)
        } catch {
          // 单个订阅者失败不影响其他订阅者与事件落库
        }
      }
    }
    return event
  }

  subscribe(runId: string, listener: RunEventListener): () => void {
    let listeners = this.listeners.get(runId)
    if (!listeners) {
      listeners = new Set<RunEventListener>()
      this.listeners.set(runId, listeners)
    }
    listeners.add(listener)
    return () => {
      const current = this.listeners.get(runId)
      if (!current) return
      current.delete(listener)
      if (current.size === 0) this.listeners.delete(runId)
    }
  }

  readAfter(runId: string, afterSeq: number, limit?: number): RunEventRow[] {
    return this.store.readEvents(runId, afterSeq, limit)
  }
}
