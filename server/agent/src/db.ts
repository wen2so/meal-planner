import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export type RunStatus =
  | 'queued'
  | 'running'
  | 'waiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'interrupted'

export type MessageRole = 'user' | 'assistant' | 'system'
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'consumed' | 'expired'
export type ApprovalDecision = 'approve' | 'reject' | null

export interface ConversationRow {
  id: string
  spaceId: string
  actorId: string
  title: string
  agentVersion: string
  createdAt: number
  updatedAt: number
  archived: boolean
}

export interface MessageRow {
  id: string
  conversationId: string
  seq: number
  role: MessageRole
  text: string
  cardJson: string | null
  runId: string | null
  createdAt: number
}

export interface RunRow {
  id: string
  conversationId: string
  spaceId: string
  actorId: string
  status: RunStatus
  inputJson: string
  outputText: string | null
  stateJson: string | null
  agentVersion: string
  usageJson: string | null
  errorCode: string | null
  errorMessage: string | null
  clientRequestId: string
  retryOf: string | null
  createdAt: number
  updatedAt: number
  heartbeatAt: number | null
}

export interface RunEventRow {
  runId: string
  seq: number
  type: string
  payloadJson: string
  createdAt: number
}

export interface ApprovalRow {
  id: string
  runId: string
  interruptionIndex: number
  toolName: string
  argsJson: string
  summaryJson: string
  status: ApprovalStatus
  decision: ApprovalDecision
  decidedAt: number | null
  expiresAt: number
}

export interface ProposalRow {
  id: string
  spaceId: string
  actorId: string
  mealId: string | null
  contextHash: string
  planJson: string
  status: 'open' | 'applied' | 'expired'
  createdAt: number
  expiresAt: number
}

export interface DraftRow {
  id: string
  spaceId: string
  actorId: string
  photo: string
  draftJson: string
  status: 'open' | 'applied'
  createdAt: number
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  title TEXT NOT NULL,
  agent_version TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id),
  seq INTEGER NOT NULL,
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  card_json TEXT,
  run_id TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE (conversation_id, seq)
);
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id),
  space_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  status TEXT NOT NULL,
  input_json TEXT NOT NULL,
  output_text TEXT,
  state_json TEXT,
  agent_version TEXT NOT NULL,
  usage_json TEXT,
  error_code TEXT,
  error_message TEXT,
  client_request_id TEXT NOT NULL,
  retry_of TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  heartbeat_at INTEGER,
  UNIQUE (actor_id, client_request_id)
);
CREATE TABLE IF NOT EXISTS run_events (
  run_id TEXT NOT NULL REFERENCES runs(id),
  seq INTEGER NOT NULL,
  type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (run_id, seq)
);
CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES runs(id),
  interruption_index INTEGER NOT NULL,
  tool_name TEXT NOT NULL,
  args_json TEXT NOT NULL,
  summary_json TEXT NOT NULL,
  status TEXT NOT NULL,
  decision TEXT,
  decided_at INTEGER,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tool_receipts (
  run_id TEXT NOT NULL REFERENCES runs(id),
  tool_call_id TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  request_id TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (run_id, tool_call_id)
);
CREATE TABLE IF NOT EXISTS plan_proposals (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  meal_id TEXT,
  context_hash TEXT NOT NULL,
  plan_json TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS photo_drafts (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  photo TEXT NOT NULL,
  draft_json TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS usage_daily (
  actor_id TEXT NOT NULL,
  space_id TEXT NOT NULL,
  day TEXT NOT NULL,
  runs INTEGER NOT NULL DEFAULT 0,
  model_calls INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (actor_id, space_id, day)
);
CREATE TABLE IF NOT EXISTS session_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  item_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS session_operations (
  operation_id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  transaction_json TEXT NOT NULL,
  applied_at INTEGER NOT NULL
);
`

const INDEXES = `
CREATE INDEX IF NOT EXISTS idx_conversations_owner
  ON conversations (space_id, actor_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_runs_conversation ON runs (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_run_events_run_seq ON run_events (run_id, seq);
CREATE INDEX IF NOT EXISTS idx_approvals_run_status ON approvals (run_id, status);
CREATE INDEX IF NOT EXISTS idx_session_items_session_seq ON session_items (session_id, seq);
`

type BindValue = string | number | null

function asText(value: unknown): string {
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return ''
  return String(value)
}

function asNumber(value: unknown): number {
  if (typeof value === 'number') return value
  if (typeof value === 'bigint') return Number(value)
  if (typeof value === 'string') return Number(value)
  return 0
}

function asNullableText(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function asNullableNumber(value: unknown): number | null {
  if (typeof value === 'number') return value
  if (typeof value === 'bigint') return Number(value)
  return null
}

function toConversation(row: Record<string, unknown>): ConversationRow {
  return {
    id: asText(row.id),
    spaceId: asText(row.space_id),
    actorId: asText(row.actor_id),
    title: asText(row.title),
    agentVersion: asText(row.agent_version),
    createdAt: asNumber(row.created_at),
    updatedAt: asNumber(row.updated_at),
    archived: asNumber(row.archived) === 1,
  }
}

function toMessage(row: Record<string, unknown>): MessageRow {
  return {
    id: asText(row.id),
    conversationId: asText(row.conversation_id),
    seq: asNumber(row.seq),
    role: asText(row.role) as MessageRole,
    text: asText(row.text),
    cardJson: asNullableText(row.card_json),
    runId: asNullableText(row.run_id),
    createdAt: asNumber(row.created_at),
  }
}

function toRun(row: Record<string, unknown>): RunRow {
  return {
    id: asText(row.id),
    conversationId: asText(row.conversation_id),
    spaceId: asText(row.space_id),
    actorId: asText(row.actor_id),
    status: asText(row.status) as RunStatus,
    inputJson: asText(row.input_json),
    outputText: asNullableText(row.output_text),
    stateJson: asNullableText(row.state_json),
    agentVersion: asText(row.agent_version),
    usageJson: asNullableText(row.usage_json),
    errorCode: asNullableText(row.error_code),
    errorMessage: asNullableText(row.error_message),
    clientRequestId: asText(row.client_request_id),
    retryOf: asNullableText(row.retry_of),
    createdAt: asNumber(row.created_at),
    updatedAt: asNumber(row.updated_at),
    heartbeatAt: asNullableNumber(row.heartbeat_at),
  }
}

function toRunEvent(row: Record<string, unknown>): RunEventRow {
  return {
    runId: asText(row.run_id),
    seq: asNumber(row.seq),
    type: asText(row.type),
    payloadJson: asText(row.payload_json),
    createdAt: asNumber(row.created_at),
  }
}

function toApproval(row: Record<string, unknown>): ApprovalRow {
  return {
    id: asText(row.id),
    runId: asText(row.run_id),
    interruptionIndex: asNumber(row.interruption_index),
    toolName: asText(row.tool_name),
    argsJson: asText(row.args_json),
    summaryJson: asText(row.summary_json),
    status: asText(row.status) as ApprovalStatus,
    decision: asNullableText(row.decision) as ApprovalDecision,
    decidedAt: asNullableNumber(row.decided_at),
    expiresAt: asNumber(row.expires_at),
  }
}

function toProposal(row: Record<string, unknown>): ProposalRow {
  return {
    id: asText(row.id),
    spaceId: asText(row.space_id),
    actorId: asText(row.actor_id),
    mealId: asNullableText(row.meal_id),
    contextHash: asText(row.context_hash),
    planJson: asText(row.plan_json),
    status: asText(row.status) as ProposalRow['status'],
    createdAt: asNumber(row.created_at),
    expiresAt: asNumber(row.expires_at),
  }
}

function toDraft(row: Record<string, unknown>): DraftRow {
  return {
    id: asText(row.id),
    spaceId: asText(row.space_id),
    actorId: asText(row.actor_id),
    photo: asText(row.photo),
    draftJson: asText(row.draft_json),
    status: asText(row.status) as DraftRow['status'],
    createdAt: asNumber(row.created_at),
  }
}

function toCount(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return 0
  return Math.max(0, Math.trunc(value))
}

function toLimit(limit: number): number {
  if (!Number.isFinite(limit)) return 0
  return Math.max(0, Math.trunc(limit))
}

/**
 * 助手运行时的 SQLite 存储。数据库路径由调用方传入，所有写入同步执行，
 * 多步写入放在事务中；同一连接内的事务可重入，嵌套调用只在最外层提交或回滚。
 */
export class AgentStore {
  private readonly db: DatabaseSync
  private depth = 0

  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
    this.db = new DatabaseSync(file)
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000')
    this.db.exec(SCHEMA)
    this.db.exec(INDEXES)
  }

  close(): void {
    this.db.close()
  }

  private run(sql: string, ...params: BindValue[]) {
    return this.db.prepare(sql).run(...params)
  }

  private get(sql: string, ...params: BindValue[]): Record<string, unknown> | undefined {
    return this.db.prepare(sql).get(...params) as Record<string, unknown> | undefined
  }

  private all(sql: string, ...params: BindValue[]): Record<string, unknown>[] {
    return this.db.prepare(sql).all(...params) as Record<string, unknown>[]
  }

  private transaction<T>(fn: () => T): T {
    if (this.depth > 0) {
      this.depth += 1
      try {
        return fn()
      } finally {
        this.depth -= 1
      }
    }
    this.db.exec('BEGIN IMMEDIATE')
    this.depth = 1
    try {
      const result = fn()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      try {
        this.db.exec('ROLLBACK')
      } catch {
        // SQLite 可能已自动回滚，保留原始错误
      }
      throw error
    } finally {
      this.depth = 0
    }
  }

  createConversation(input: {
    id: string
    spaceId: string
    actorId: string
    title: string
    agentVersion: string
    now: number
  }): ConversationRow {
    this.run(
      `INSERT INTO conversations
        (id, space_id, actor_id, title, agent_version, created_at, updated_at, archived)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
      input.id,
      input.spaceId,
      input.actorId,
      input.title,
      input.agentVersion,
      input.now,
      input.now
    )
    return {
      id: input.id,
      spaceId: input.spaceId,
      actorId: input.actorId,
      title: input.title,
      agentVersion: input.agentVersion,
      createdAt: input.now,
      updatedAt: input.now,
      archived: false,
    }
  }

  listConversations(spaceId: string, actorId: string): ConversationRow[] {
    return this.all(
      `SELECT * FROM conversations
       WHERE space_id = ? AND actor_id = ? AND archived = 0
       ORDER BY updated_at DESC, created_at DESC`,
      spaceId,
      actorId
    ).map(toConversation)
  }

  getConversation(id: string, spaceId: string, actorId: string): ConversationRow {
    const row = this.get(
      'SELECT * FROM conversations WHERE id = ? AND space_id = ? AND actor_id = ?',
      id,
      spaceId,
      actorId
    )
    if (!row) throw new Error('找不到这个对话')
    return toConversation(row)
  }

  touchConversation(id: string, now: number): void {
    this.run('UPDATE conversations SET updated_at = ? WHERE id = ?', now, id)
  }

  archiveConversation(id: string, now: number): void {
    this.run('UPDATE conversations SET archived = 1, updated_at = ? WHERE id = ?', now, id)
  }

  addMessage(input: {
    id: string
    conversationId: string
    role: MessageRole
    text: string
    cardJson?: string | null
    runId?: string | null
    now: number
  }): MessageRow {
    const cardJson = input.cardJson ?? null
    const runId = input.runId ?? null
    const seq = this.transaction(() => {
      const row = this.get(
        `SELECT COALESCE(MAX(seq), 0) + 1 AS next
         FROM chat_messages WHERE conversation_id = ?`,
        input.conversationId
      )
      const next = row ? asNumber(row.next) : 1
      this.run(
        `INSERT INTO chat_messages
          (id, conversation_id, seq, role, text, card_json, run_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        input.id,
        input.conversationId,
        next,
        input.role,
        input.text,
        cardJson,
        runId,
        input.now
      )
      return next
    })
    return {
      id: input.id,
      conversationId: input.conversationId,
      seq,
      role: input.role,
      text: input.text,
      cardJson,
      runId,
      createdAt: input.now,
    }
  }

  listMessages(conversationId: string, limit?: number): MessageRow[] {
    if (limit === undefined) {
      return this.all(
        'SELECT * FROM chat_messages WHERE conversation_id = ? ORDER BY seq ASC',
        conversationId
      ).map(toMessage)
    }
    const size = toLimit(limit)
    if (size === 0) return []
    return this.all(
      `SELECT * FROM (
         SELECT * FROM chat_messages WHERE conversation_id = ? ORDER BY seq DESC LIMIT ?
       ) ORDER BY seq ASC`,
      conversationId,
      size
    ).map(toMessage)
  }

  createRun(input: {
    id: string
    conversationId: string
    spaceId: string
    actorId: string
    status: RunStatus
    inputJson: string
    agentVersion: string
    clientRequestId: string
    retryOf?: string | null
    now: number
  }): RunRow {
    const retryOf = input.retryOf ?? null
    this.run(
      `INSERT INTO runs
        (id, conversation_id, space_id, actor_id, status, input_json, output_text,
         state_json, agent_version, usage_json, error_code, error_message,
         client_request_id, retry_of, created_at, updated_at, heartbeat_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, NULL, NULL, NULL, ?, ?, ?, ?, NULL)`,
      input.id,
      input.conversationId,
      input.spaceId,
      input.actorId,
      input.status,
      input.inputJson,
      input.agentVersion,
      input.clientRequestId,
      retryOf,
      input.now,
      input.now
    )
    return {
      id: input.id,
      conversationId: input.conversationId,
      spaceId: input.spaceId,
      actorId: input.actorId,
      status: input.status,
      inputJson: input.inputJson,
      outputText: null,
      stateJson: null,
      agentVersion: input.agentVersion,
      usageJson: null,
      errorCode: null,
      errorMessage: null,
      clientRequestId: input.clientRequestId,
      retryOf,
      createdAt: input.now,
      updatedAt: input.now,
      heartbeatAt: null,
    }
  }

  getRun(id: string, spaceId?: string, actorId?: string): RunRow | null {
    const conditions = ['id = ?']
    const params: BindValue[] = [id]
    if (spaceId !== undefined) {
      conditions.push('space_id = ?')
      params.push(spaceId)
    }
    if (actorId !== undefined) {
      conditions.push('actor_id = ?')
      params.push(actorId)
    }
    const row = this.get(`SELECT * FROM runs WHERE ${conditions.join(' AND ')}`, ...params)
    return row ? toRun(row) : null
  }

  getRunByClientRequestId(actorId: string, clientRequestId: string): RunRow | null {
    const row = this.get(
      'SELECT * FROM runs WHERE actor_id = ? AND client_request_id = ?',
      actorId,
      clientRequestId
    )
    return row ? toRun(row) : null
  }

  updateRun(
    id: string,
    patch: Partial<
      Pick<
        RunRow,
        | 'status'
        | 'outputText'
        | 'stateJson'
        | 'usageJson'
        | 'errorCode'
        | 'errorMessage'
        | 'heartbeatAt'
        | 'updatedAt'
      >
    >
  ): void {
    const columns: Record<string, string> = {
      status: 'status',
      outputText: 'output_text',
      stateJson: 'state_json',
      usageJson: 'usage_json',
      errorCode: 'error_code',
      errorMessage: 'error_message',
      heartbeatAt: 'heartbeat_at',
      updatedAt: 'updated_at',
    }
    const assignments: string[] = []
    const params: BindValue[] = []
    for (const [key, value] of Object.entries(patch)) {
      const column = columns[key]
      if (!column || value === undefined) continue
      assignments.push(`${column} = ?`)
      params.push(value as BindValue)
    }
    if (assignments.length === 0) return
    params.push(id)
    this.run(`UPDATE runs SET ${assignments.join(', ')} WHERE id = ?`, ...params)
  }

  listRuns(conversationId: string): RunRow[] {
    return this.all(
      'SELECT * FROM runs WHERE conversation_id = ? ORDER BY created_at ASC, rowid ASC',
      conversationId
    ).map(toRun)
  }

  // staleBefore 是截止时间戳；心跳（没有心跳时用更新时间）早于它的运行视为中断。
  markStaleRuns(now: number, staleBefore: number): number {
    const result = this.run(
      `UPDATE runs SET status = 'interrupted', updated_at = ?
       WHERE status = 'running' AND COALESCE(heartbeat_at, updated_at) < ?`,
      now,
      staleBefore
    )
    return Number(result.changes)
  }

  appendEvent(runId: string, type: string, payloadJson: string, now: number): RunEventRow {
    const seq = this.transaction(() => {
      const row = this.get(
        'SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM run_events WHERE run_id = ?',
        runId
      )
      const next = row ? asNumber(row.next) : 1
      this.run(
        `INSERT INTO run_events (run_id, seq, type, payload_json, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        runId,
        next,
        type,
        payloadJson,
        now
      )
      return next
    })
    return { runId, seq, type, payloadJson, createdAt: now }
  }

  readEvents(runId: string, afterSeq: number, limit?: number): RunEventRow[] {
    if (limit === undefined) {
      return this.all(
        'SELECT * FROM run_events WHERE run_id = ? AND seq > ? ORDER BY seq ASC',
        runId,
        afterSeq
      ).map(toRunEvent)
    }
    const size = toLimit(limit)
    if (size === 0) return []
    return this.all(
      `SELECT * FROM run_events
       WHERE run_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?`,
      runId,
      afterSeq,
      size
    ).map(toRunEvent)
  }

  createApprovals(
    runId: string,
    items: {
      id: string
      interruptionIndex: number
      toolName: string
      argsJson: string
      summaryJson: string
      expiresAt: number
    }[],
    _now: number
  ): ApprovalRow[] {
    return this.transaction(() =>
      items.map((item) => {
        this.run(
          `INSERT INTO approvals
            (id, run_id, interruption_index, tool_name, args_json, summary_json,
             status, decision, decided_at, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, ?)`,
          item.id,
          runId,
          item.interruptionIndex,
          item.toolName,
          item.argsJson,
          item.summaryJson,
          item.expiresAt
        )
        return {
          id: item.id,
          runId,
          interruptionIndex: item.interruptionIndex,
          toolName: item.toolName,
          argsJson: item.argsJson,
          summaryJson: item.summaryJson,
          status: 'pending' as const,
          decision: null,
          decidedAt: null,
          expiresAt: item.expiresAt,
        }
      })
    )
  }

  listPendingApprovals(runId: string): ApprovalRow[] {
    return this.all(
      `SELECT * FROM approvals
       WHERE run_id = ? AND status = 'pending'
       ORDER BY interruption_index ASC, id ASC`,
      runId
    ).map(toApproval)
  }

  getApproval(id: string, runId: string): ApprovalRow | null {
    const row = this.get('SELECT * FROM approvals WHERE id = ? AND run_id = ?', id, runId)
    return row ? toApproval(row) : null
  }

  consumeApproval(id: string, runId: string, decision: 'approve' | 'reject', now: number): boolean {
    const result = this.run(
      `UPDATE approvals SET status = 'consumed', decision = ?, decided_at = ?
       WHERE id = ? AND run_id = ? AND status = 'pending'`,
      decision,
      now,
      id,
      runId
    )
    return Number(result.changes) > 0
  }

  expireApprovals(now: number): number {
    const result = this.run(
      `UPDATE approvals SET status = 'expired'
       WHERE status = 'pending' AND expires_at <= ?`,
      now
    )
    return Number(result.changes)
  }

  getToolReceipt(runId: string, toolCallId: string): string | null {
    const row = this.get(
      'SELECT result_json FROM tool_receipts WHERE run_id = ? AND tool_call_id = ?',
      runId,
      toolCallId
    )
    return row ? asNullableText(row.result_json) : null
  }

  putToolReceipt(input: {
    runId: string
    toolCallId: string
    toolName: string
    requestId: string
    resultJson: string
    now: number
  }): void {
    this.run(
      `INSERT INTO tool_receipts
        (run_id, tool_call_id, tool_name, request_id, result_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(run_id, tool_call_id) DO UPDATE SET
         tool_name = excluded.tool_name,
         request_id = excluded.request_id,
         result_json = excluded.result_json`,
      input.runId,
      input.toolCallId,
      input.toolName,
      input.requestId,
      input.resultJson,
      input.now
    )
  }

  createProposal(input: {
    id: string
    spaceId: string
    actorId: string
    mealId?: string | null
    contextHash: string
    planJson: string
    now: number
    expiresAt: number
  }): ProposalRow {
    const mealId = input.mealId ?? null
    this.run(
      `INSERT INTO plan_proposals
        (id, space_id, actor_id, meal_id, context_hash, plan_json, status, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
      input.id,
      input.spaceId,
      input.actorId,
      mealId,
      input.contextHash,
      input.planJson,
      input.now,
      input.expiresAt
    )
    return {
      id: input.id,
      spaceId: input.spaceId,
      actorId: input.actorId,
      mealId,
      contextHash: input.contextHash,
      planJson: input.planJson,
      status: 'open',
      createdAt: input.now,
      expiresAt: input.expiresAt,
    }
  }

  getProposal(id: string, spaceId: string, actorId: string): ProposalRow | null {
    const row = this.get(
      'SELECT * FROM plan_proposals WHERE id = ? AND space_id = ? AND actor_id = ?',
      id,
      spaceId,
      actorId
    )
    return row ? toProposal(row) : null
  }

  markProposalApplied(id: string, _now: number): void {
    this.run(`UPDATE plan_proposals SET status = 'applied' WHERE id = ? AND status = 'open'`, id)
  }

  createDraft(input: {
    id: string
    spaceId: string
    actorId: string
    photo: string
    draftJson: string
    now: number
  }): DraftRow {
    this.run(
      `INSERT INTO photo_drafts (id, space_id, actor_id, photo, draft_json, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'open', ?)`,
      input.id,
      input.spaceId,
      input.actorId,
      input.photo,
      input.draftJson,
      input.now
    )
    return {
      id: input.id,
      spaceId: input.spaceId,
      actorId: input.actorId,
      photo: input.photo,
      draftJson: input.draftJson,
      status: 'open',
      createdAt: input.now,
    }
  }

  getDraft(id: string, spaceId: string, actorId: string): DraftRow | null {
    const row = this.get(
      'SELECT * FROM photo_drafts WHERE id = ? AND space_id = ? AND actor_id = ?',
      id,
      spaceId,
      actorId
    )
    return row ? toDraft(row) : null
  }

  markDraftApplied(id: string, _now: number): void {
    this.run(`UPDATE photo_drafts SET status = 'applied' WHERE id = ? AND status = 'open'`, id)
  }

  addUsage(input: {
    actorId: string
    spaceId: string
    day: string
    runs?: number
    modelCalls?: number
    inputTokens?: number
    outputTokens?: number
  }): void {
    this.run(
      `INSERT INTO usage_daily
        (actor_id, space_id, day, runs, model_calls, input_tokens, output_tokens)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(actor_id, space_id, day) DO UPDATE SET
         runs = usage_daily.runs + excluded.runs,
         model_calls = usage_daily.model_calls + excluded.model_calls,
         input_tokens = usage_daily.input_tokens + excluded.input_tokens,
         output_tokens = usage_daily.output_tokens + excluded.output_tokens`,
      input.actorId,
      input.spaceId,
      input.day,
      toCount(input.runs),
      toCount(input.modelCalls),
      toCount(input.inputTokens),
      toCount(input.outputTokens)
    )
  }

  getUsage(
    actorId: string,
    spaceId: string,
    day: string
  ): { runs: number; modelCalls: number; inputTokens: number; outputTokens: number } {
    const row = this.get(
      `SELECT runs, model_calls, input_tokens, output_tokens FROM usage_daily
       WHERE actor_id = ? AND space_id = ? AND day = ?`,
      actorId,
      spaceId,
      day
    )
    if (!row) return { runs: 0, modelCalls: 0, inputTokens: 0, outputTokens: 0 }
    return {
      runs: asNumber(row.runs),
      modelCalls: asNumber(row.model_calls),
      inputTokens: asNumber(row.input_tokens),
      outputTokens: asNumber(row.output_tokens),
    }
  }

  /** 事件保留 7 天，对话与运行数据保留 30 天；运行中的 run 不删。 */
  cleanup(now: number): void {
    const eventCutoff = now - 7 * 86400000,
      dataCutoff = now - 30 * 86400000
    this.transaction(() => {
      this.run('DELETE FROM run_events WHERE created_at < ?', eventCutoff)
      this.run('DELETE FROM approvals WHERE expires_at < ?', eventCutoff)
      this.run(
        "UPDATE runs SET status = 'interrupted', updated_at = ? WHERE status = 'waiting_approval' AND created_at < ?",
        now,
        dataCutoff
      )
      this.run(
        `DELETE FROM tool_receipts WHERE run_id IN (SELECT id FROM runs WHERE created_at < ?)`,
        dataCutoff
      )
      this.run(
        `DELETE FROM run_events WHERE run_id IN (SELECT id FROM runs WHERE created_at < ?)`,
        dataCutoff
      )
      this.run(
        `DELETE FROM approvals WHERE run_id IN (SELECT id FROM runs WHERE created_at < ?)`,
        dataCutoff
      )
      this.run(
        `DELETE FROM runs WHERE created_at < ? AND status IN ('completed','failed','cancelled','interrupted')`,
        dataCutoff
      )
      this.run('DELETE FROM chat_messages WHERE created_at < ?', dataCutoff)
      this.run('DELETE FROM session_items WHERE created_at < ?', dataCutoff)
      this.run('DELETE FROM session_operations WHERE applied_at < ?', dataCutoff)
      this.run('DELETE FROM plan_proposals WHERE created_at < ?', dataCutoff)
      this.run('DELETE FROM photo_drafts WHERE created_at < ?', dataCutoff)
    })
  }

  getSessionItems(sessionId: string, limit?: number): string[] {
    if (limit === undefined) {
      return this.all(
        'SELECT item_json FROM session_items WHERE session_id = ? ORDER BY seq ASC',
        sessionId
      ).map((row) => asText(row.item_json))
    }
    const size = toLimit(limit)
    if (size === 0) return []
    return this.all(
      `SELECT item_json FROM (
         SELECT seq, item_json FROM session_items
         WHERE session_id = ? ORDER BY seq DESC LIMIT ?
       ) ORDER BY seq ASC`,
      sessionId,
      size
    ).map((row) => asText(row.item_json))
  }

  appendSessionItems(sessionId: string, itemsJson: string[], now: number): void {
    if (itemsJson.length === 0) return
    this.transaction(() => {
      const row = this.get(
        'SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM session_items WHERE session_id = ?',
        sessionId
      )
      const next = row ? asNumber(row.next) : 1
      for (let index = 0; index < itemsJson.length; index += 1) {
        this.run(
          `INSERT INTO session_items (session_id, seq, item_json, created_at)
           VALUES (?, ?, ?, ?)`,
          sessionId,
          next + index,
          itemsJson[index],
          now
        )
      }
    })
  }

  popSessionItem(sessionId: string): string | null {
    return this.transaction(() => {
      const row = this.get(
        `SELECT id, item_json FROM session_items
         WHERE session_id = ? ORDER BY seq DESC LIMIT 1`,
        sessionId
      )
      if (!row) return null
      this.run('DELETE FROM session_items WHERE id = ?', asNumber(row.id))
      return asNullableText(row.item_json)
    })
  }

  clearSession(sessionId: string): void {
    this.run('DELETE FROM session_items WHERE session_id = ?', sessionId)
  }

  applySessionTransaction(
    sessionId: string,
    operationId: string,
    transactionJson: string,
    apply: () => void
  ): boolean {
    return this.transaction(() => {
      const existing = this.get(
        'SELECT session_id, transaction_json FROM session_operations WHERE operation_id = ?',
        operationId
      )
      if (existing) {
        const sameSession = asText(existing.session_id) === sessionId
        const sameTransaction = asText(existing.transaction_json) === transactionJson
        if (!sameSession || !sameTransaction) {
          throw new Error('同一操作标识对应了不同的历史修改')
        }
        return false
      }
      apply()
      this.run(
        `INSERT INTO session_operations (operation_id, session_id, transaction_json, applied_at)
         VALUES (?, ?, ?, ?)`,
        operationId,
        sessionId,
        transactionJson,
        Date.now()
      )
      return true
    })
  }
}
