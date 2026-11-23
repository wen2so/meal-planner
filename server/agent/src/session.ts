import type {
  AgentInputItem,
  SessionHistoryTransactionArgs,
  SessionHistoryTransactionAwareSession,
} from '@openai/agents-core'
import { AgentStore } from './db'

const MAX_ITEMS_PER_CHANGE = 200
const MAX_TEXT_BYTES = 2 * 1024 * 1024

function parseItem(raw: string): AgentInputItem | undefined {
  try {
    const value: unknown = JSON.parse(raw)
    if (value === null || typeof value !== 'object') return undefined
    return value as AgentInputItem
  } catch {
    return undefined
  }
}

function serializeItems(items: unknown[]): { serialized: string[]; bytes: number } {
  if (items.length > MAX_ITEMS_PER_CHANGE) {
    throw new Error('单次最多写入 200 条历史')
  }
  const serialized: string[] = []
  let bytes = 0
  for (const item of items) {
    const json = JSON.stringify(item)
    if (typeof json !== 'string') throw new Error('历史条目无法序列化')
    bytes += Buffer.byteLength(json, 'utf8')
    serialized.push(json)
  }
  return { serialized, bytes }
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => (entry === undefined ? null : canonicalize(entry)))
  }
  if (value !== null && typeof value === 'object') {
    const source = value as Record<string, unknown>
    const target: Record<string, unknown> = {}
    for (const key of Object.keys(source).sort()) {
      const entry = source[key]
      if (entry === undefined) continue
      target[key] = canonicalize(entry)
    }
    return target
  }
  return value
}

function canonicalJson(value: unknown): string {
  let json: string | undefined
  try {
    json = JSON.stringify(canonicalize(value))
  } catch {
    throw new Error('历史内容无法序列化')
  }
  if (typeof json !== 'string') throw new Error('历史内容无法序列化')
  return json
}

/**
 * 基于 AgentStore 的会话历史。条目按 JSON 文本逐条保存，读取时返回最近若干条的正序内容；
 * 历史事务以操作标识 + 规范化 JSON 保证重试幂等，replace_suffix 先校验尾部再整体替换。
 */
export class SqliteSession implements SessionHistoryTransactionAwareSession {
  private readonly store: AgentStore
  private readonly sessionId: string
  private readonly limit: number

  constructor(store: AgentStore, sessionId: string, limit = 40) {
    this.store = store
    this.sessionId = sessionId
    this.limit = Number.isFinite(limit) && limit > 0 ? Math.trunc(limit) : 40
  }

  async getSessionId(): Promise<string> {
    return this.sessionId
  }

  async getItems(limit?: number): Promise<AgentInputItem[]> {
    const size = limit === undefined ? this.limit : limit
    const raw = this.store.getSessionItems(this.sessionId, size)
    const items: AgentInputItem[] = []
    for (const value of raw) {
      const item = parseItem(value)
      if (item !== undefined) items.push(item)
    }
    return items
  }

  async addItems(items: AgentInputItem[]): Promise<void> {
    if (!Array.isArray(items)) throw new Error('历史条目格式不正确')
    if (items.length === 0) return
    const { serialized, bytes } = serializeItems(items)
    if (bytes > MAX_TEXT_BYTES) throw new Error('单次历史内容不能超过 2MB')
    this.store.appendSessionItems(this.sessionId, serialized, Date.now())
  }

  async popItem(): Promise<AgentInputItem | undefined> {
    for (;;) {
      const raw = this.store.popSessionItem(this.sessionId)
      if (raw === null) return undefined
      const item = parseItem(raw)
      if (item !== undefined) return item
    }
  }

  async clearSession(): Promise<void> {
    this.store.clearSession(this.sessionId)
  }

  async applyHistoryTransaction(args: SessionHistoryTransactionArgs): Promise<void> {
    const source = args as unknown as { operationId?: unknown; transaction?: unknown } | undefined
    const operationId = source?.operationId
    if (typeof operationId !== 'string' || operationId.trim() === '') {
      throw new Error('历史修改缺少操作标识')
    }
    const raw = source?.transaction
    if (!raw || typeof raw !== 'object') throw new Error('历史修改格式不正确')
    const kind = (raw as { type?: unknown }).type
    let appendedJson: string[] | null = null
    let expected: AgentInputItem[] | null = null
    let replacedJson: string[] | null = null
    if (kind === 'append_items') {
      const items = (raw as { items?: unknown }).items
      if (!Array.isArray(items)) throw new Error('历史修改格式不正确')
      const { serialized, bytes } = serializeItems(items)
      if (bytes > MAX_TEXT_BYTES) throw new Error('单次历史内容不能超过 2MB')
      appendedJson = serialized
    } else if (kind === 'replace_suffix') {
      const record = raw as { expectedSuffix?: unknown; replacement?: unknown }
      if (!Array.isArray(record.expectedSuffix) || !Array.isArray(record.replacement)) {
        throw new Error('历史修改格式不正确')
      }
      const expectedItems = record.expectedSuffix
      const replacementItems = record.replacement
      if (expectedItems.length + replacementItems.length > MAX_ITEMS_PER_CHANGE) {
        throw new Error('单次最多写入 200 条历史')
      }
      const expectedSerialized = serializeItems(expectedItems)
      const replacementSerialized = serializeItems(replacementItems)
      if (expectedSerialized.bytes + replacementSerialized.bytes > MAX_TEXT_BYTES) {
        throw new Error('单次历史内容不能超过 2MB')
      }
      expected = expectedItems as AgentInputItem[]
      replacedJson = replacementSerialized.serialized
    } else {
      throw new Error('不支持的历史修改类型')
    }
    const transactionJson = canonicalJson(raw)
    const now = Date.now()
    const appended = appendedJson
    const tail = expected
    const replaced = replacedJson
    this.store.applySessionTransaction(this.sessionId, operationId, transactionJson, () => {
      if (appended !== null) {
        this.store.appendSessionItems(this.sessionId, appended, now)
        return
      }
      const expectedItems = tail ?? []
      const replacementJson = replaced ?? []
      const current = this.store.getSessionItems(this.sessionId)
      const start = current.length - expectedItems.length
      let matches = start >= 0
      for (let index = 0; matches && index < expectedItems.length; index += 1) {
        const stored = parseItem(current[start + index])
        if (stored === undefined) {
          matches = false
          break
        }
        try {
          matches = canonicalJson(stored) === canonicalJson(expectedItems[index])
        } catch {
          matches = false
        }
      }
      if (!matches) throw new Error('历史尾部与预期不一致，未修改历史')
      for (let index = 0; index < expectedItems.length; index += 1) {
        this.store.popSessionItem(this.sessionId)
      }
      this.store.appendSessionItems(this.sessionId, replacementJson, now)
    })
  }
}
