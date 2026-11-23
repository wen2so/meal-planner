import crypto from 'node:crypto'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Agent, Runner, RunState, retryPolicies, tool } from '@openai/agents'
import { RunContext } from '@openai/agents-core'
import { assistantContext, intentAvoids } from '../../lib/assistant.js'
import { stableJson } from '../../lib/commands.js'
import { activeMeal, day, execute, mealOf, mealSlot, memberOf } from '../../lib/index.js'
import { pantryItems } from '../../lib/pantry.js'
import { PlanSchema, PhotoSchema, RecipePhotoSchema, SimpleRecipeSchema } from './agents'
import type { PlanOutput, PhotoOutput, RecipePhotoOutput } from './agents'
import type { AgentStore, ApprovalRow, MessageRow, RunEventRow, RunRow, RunStatus } from './db'
import type { RunEventHub } from './events'
import { findOpenMeal, readMealPlan } from './meal-plan'
import {
  buildSnapshot,
  photoInstructions,
  plannerInstructions,
  recipePhotoInstructions,
  toolTitle,
} from './prompts'
import { SqliteSession } from './session'
import { planContextHash } from './tools'
import type { PlannerOutput } from './tools'
import type {
  AgentCard,
  AgentRuntime,
  AppContext,
  RuntimeOptions,
  SpaceStore,
  StorageLike,
  WeatherLike,
} from './types'
import type { Env, Space } from '../../lib/index.js'

const PHOTO_PATH = /^spaces\/([\w-]+)\/([\w-]+)\/[\w.-]+\.(?:jpg|jpeg|png|webp)$/i
const TERMINAL: RunStatus[] = ['completed', 'failed', 'cancelled', 'interrupted']
const RETRYABLE = new Set([
  'AI_TIMEOUT',
  'AI_UPSTREAM',
  'AI_ERROR',
  'MODEL_TIMEOUT',
  'MODEL_UPSTREAM',
  'RUN_INTERRUPTED',
])
type IntakeKind = 'stock' | 'recipe'
type IntakeOutput = PhotoOutput | RecipePhotoOutput

export interface AgentServiceDeps {
  store: SpaceStore
  storage: StorageLike
  weather?: WeatherLike
  db: AgentStore
  hub: RunEventHub
  runner: Runner
  auxRunner: Runner
  concierge: Agent<any, any>
  runPhoto(
    input: unknown[],
    context: AppContext,
    kind: IntakeKind,
    signal?: AbortSignal
  ): Promise<{ output: IntakeOutput; usage: ReturnType<typeof usageOf> }>
  env: Record<string, string | undefined>
  makeEnv: () => Env
  now: () => number
  dailyRuns: number
  maxTurns: number
  agentVersion: string
}

function agentError(code: string, message: string) {
  return Object.assign(new Error(message), { code })
}

function retrySettings() {
  return {
    maxRetries: 1,
    backoff: { initialDelayMs: 500, maxDelayMs: 2000, multiplier: 2, jitter: true },
    policy: retryPolicies.any(
      retryPolicies.providerSuggested(),
      retryPolicies.retryAfter(),
      retryPolicies.networkError(),
      retryPolicies.httpStatus([408, 409, 425, 429, 500, 502, 503, 504])
    ),
  }
}

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

function failureDetails(error: unknown) {
  const value = error as { code?: string; name?: string; message?: string }
  if (value?.name === 'AbortError') return { code: 'RUN_CANCELLED', message: '这次先停下了' }
  if (value?.name === 'MaxTurnsExceededError')
    return { code: 'AI_FORMAT', message: '这次想得有点久，先看看已经做好的部分' }
  if (value?.name === 'ModelTimeoutError' || value?.name === 'TimeoutError')
    return { code: 'AI_TIMEOUT', message: '这次等得有点久，可以再试一次' }
  if (value?.name === 'ToolTimeoutError')
    return { code: 'TOOL_TIMEOUT', message: '有一项操作等太久了，请再试一次' }
  if (value?.name === 'ModelBehaviorError' || value?.name === 'SyntaxError')
    return { code: 'AI_FORMAT', message: '这次整理的内容不完整，重试通常就好' }
  if (value?.name === 'ModelRefusalError')
    return { code: 'AI_REFUSAL', message: '这次没法处理，换个说法试试' }
  if (typeof value?.code === 'string' && value.code)
    return {
      code: value.code,
      message: value.message || '这次没做成，请再试一次',
    }
  return { code: 'AI_ERROR', message: 'AI 助手暂时没响应，稍后重试或先用页面里的功能' }
}

function usageOf(state: any) {
  const usage = state?.usage || {}
  return {
    requests: Number(usage.requests || 0),
    inputTokens: Number(usage.inputTokens || 0),
    outputTokens: Number(usage.outputTokens || 0),
    totalTokens: Number(usage.totalTokens || 0),
  }
}

function titleOf(text: string) {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.slice(0, 18) || '新的对话'
}

function cleanReply(value: string) {
  return value
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .trim()
}

function photoMime(buffer: Buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return 'image/jpeg'
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
    return 'image/png'
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP')
    return 'image/webp'
  return ''
}

function interruptionArgs(item: any): Record<string, unknown> {
  const raw = item?.arguments
  if (!raw) return {}
  if (typeof raw === 'object') return raw
  return parseJson<Record<string, unknown>>(String(raw), {})
}

function messageWire(row: MessageRow) {
  return {
    id: row.id,
    role: row.role,
    ...(row.text ? { text: row.text } : {}),
    ...(row.cardJson ? { card: parseJson<AgentCard | undefined>(row.cardJson, undefined) } : {}),
    ...(row.runId ? { runId: row.runId } : {}),
    createdAt: row.createdAt,
  }
}

export function createAgentService(deps: AgentServiceDeps) {
  const active = new Map<string, { controller: AbortController; promise: Promise<void> }>()
  const now = () => deps.now()

  function publicConversation(row: ReturnType<AgentStore['getConversation']>) {
    const messages = deps.db.listMessages(row.id, 50)
    const last = messages[messages.length - 1]
    return {
      id: row.id,
      title: row.title,
      updatedAt: row.updatedAt,
      ...(last
        ? {
            preview:
              last.text ||
              (last.cardJson ? parseJson<{ title?: string }>(last.cardJson, {}).title || '' : ''),
          }
        : {}),
    }
  }

  function approvalCard(rows: ApprovalRow[]): Extract<AgentCard, { type: 'approval' }> | null {
    if (!rows.length) return null
    const summaries = rows.map((row) =>
      parseJson<{
        title?: string
        detail?: string
        confirmLabel?: string
        cancelLabel?: string
      }>(row.summaryJson, {})
    )
    return {
      type: 'approval',
      approvalId: rows[0].id,
      items: rows.map((row, index) => ({
        decisionId: row.id,
        title: summaries[index].title || '确认这个操作',
        detail: summaries[index].detail || '',
      })),
      confirmLabel: summaries[0].confirmLabel || '确认',
      cancelLabel: summaries[0].cancelLabel || '先不做',
      expiresAt: rows[0].expiresAt,
    }
  }

  function publicRun(row: RunRow) {
    const messages = deps.db
      .listMessages(row.conversationId, 200)
      .filter((message) => message.runId === row.id)
    const cards = messages
      .map((message) => parseJson<AgentCard | undefined>(message.cardJson, undefined))
      .filter((card): card is AgentCard => !!card)
    const approvalRows =
      row.status === 'waiting_approval' ? deps.db.listPendingApprovals(row.id) : []
    const approval = approvalCard(approvalRows)
    const approvals = approval
      ? [
          {
            id: approvalRows[0].id,
            items: approval.items,
            confirmLabel: approval.confirmLabel,
            cancelLabel: approval.cancelLabel,
            expiresAt: approval.expiresAt,
          },
        ]
      : []
    const lastText = [...messages]
      .reverse()
      .find((message) => message.role === 'assistant' && message.text)
    return {
      id: row.id,
      conversationId: row.conversationId,
      status: row.status,
      ...(row.outputText || lastText?.text ? { text: row.outputText || lastText?.text } : {}),
      cards,
      approvals,
      ...(row.errorCode
        ? {
            error: {
              code: row.errorCode,
              message: row.errorMessage || '这次没做成，请再试一次',
              retryable: RETRYABLE.has(row.errorCode),
            },
          }
        : {}),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  }

  async function contextFor(run: RunRow) {
    const space = await deps.store.get(run.spaceId)
    memberOf(space, run.actorId)
    const input = parseJson<{
      weather?: unknown
      mealId?: string
      previousProposalId?: string
    }>(run.inputJson, {})
    return {
      space,
      input,
      context: {
        actorId: run.actorId,
        spaceId: run.spaceId,
        conversationId: run.conversationId,
        runId: run.id,
        mealId: input.mealId,
        snapshot: buildSnapshot(space, now(), input.weather, input.mealId),
        previousProposalId: input.previousProposalId,
      } satisfies AppContext,
    }
  }

  function launch(runId: string, task: (signal: AbortSignal) => Promise<void>) {
    const controller = new AbortController()
    const promise = task(controller.signal)
      .catch(() => {})
      .finally(() => active.delete(runId))
    active.set(runId, { controller, promise })
  }

  async function persistError(run: RunRow, error: unknown, signal?: AbortSignal) {
    if (signal?.aborted) {
      deps.db.updateRun(run.id, {
        status: 'cancelled',
        errorCode: 'RUN_CANCELLED',
        errorMessage: '这次先停下了',
        updatedAt: now(),
      })
      deps.hub.append(run.id, 'cancelled', { message: '这次先停下了' }, now())
      return
    }
    const detail = failureDetails(error)
    deps.db.updateRun(run.id, {
      status: 'failed',
      errorCode: detail.code,
      errorMessage: detail.message,
      updatedAt: now(),
    })
    const card: AgentCard = {
      type: 'error',
      title: '这次没做成',
      message: detail.message,
      retryable: RETRYABLE.has(detail.code),
    }
    deps.db.addMessage({
      id: crypto.randomUUID(),
      conversationId: run.conversationId,
      role: 'assistant',
      text: '',
      cardJson: JSON.stringify(card),
      runId: run.id,
      now: now(),
    })
    deps.hub.append(run.id, 'failed', { code: detail.code, message: detail.message }, now())
  }

  async function executeConcierge(runId: string, state?: any, signal?: AbortSignal) {
    const run = deps.db.getRun(runId)
    if (!run) return
    const { context } = await contextFor(run)
    const session = new SqliteSession(deps.db, run.conversationId)
    const input = parseJson<{ text?: string; photo?: string }>(run.inputJson, {}).text || ''
    let accumulated = '',
      pending = '',
      timer: NodeJS.Timeout | null = null
    const flush = () => {
      if (timer) {
        clearTimeout(timer)
        timer = null
      }
      if (!pending) return
      deps.hub.append(run.id, 'token', { delta: pending }, now())
      pending = ''
    }
    const push = (delta: string) => {
      accumulated += delta
      pending += delta
      if (!timer) timer = setTimeout(flush, 80)
    }

    try {
      const stream = (await deps.runner.run(deps.concierge, state ?? input, {
        stream: true,
        context: new RunContext(context),
        session,
        maxTurns: deps.maxTurns,
        signal,
        toolExecution: { maxFunctionToolConcurrency: 1 },
        toolNotFoundBehavior: 'return_error_to_model',
        toolErrorFormatter: (info: { defaultMessage: string }) => info.defaultMessage,
      })) as any

      for await (const event of stream) {
        if (
          event.type === 'raw_model_stream_event' &&
          event.data?.type === 'output_text_delta' &&
          typeof event.data.delta === 'string'
        ) {
          push(event.data.delta)
        } else if (event.type === 'run_item_stream_event') {
          const name = event.item?.name || event.item?.rawItem?.name
          if (!name) continue
          if (event.name === 'tool_called')
            deps.hub.append(
              run.id,
              'step',
              { tool: name, phase: 'start', title: toolTitle(name) },
              now()
            )
          else if (event.name === 'tool_output')
            deps.hub.append(
              run.id,
              'step',
              { tool: name, phase: 'done', title: toolTitle(name) },
              now()
            )
        }
      }
      await stream.completed
      flush()
      if (stream.error) throw stream.error

      if (stream.cancelled) {
        deps.db.updateRun(run.id, {
          status: 'cancelled',
          errorCode: 'RUN_CANCELLED',
          errorMessage: '这次先停下了',
          updatedAt: now(),
        })
        deps.hub.append(run.id, 'cancelled', { message: '这次先停下了' }, now())
        return
      }

      if (stream.interruptions?.length) {
        const interruptions = stream.state.getInterruptions()
        const rows: ApprovalRow[] = []
        const approvalItems: Extract<AgentCard, { type: 'approval' }>['items'] = []
        for (const [index, item] of interruptions.entries()) {
          const name = String(item.name || 'unknown')
          const args = interruptionArgs(item)
          let preview: {
            title: string
            detail: string
            confirmLabel: string
            cancelLabel: string
          }
          try {
            preview = await import('./tools').then((module) =>
              module.previewApproval(name, args, context, deps)
            )
          } catch {
            preview = {
              title: '确认这个操作',
              detail: '这一步会修改共享餐桌的数据，请确认后再继续。',
              confirmLabel: '确认',
              cancelLabel: '先不做',
            }
          }
          const rowId = crypto.randomUUID(),
            expiresAt = now() + 10 * 60000
          deps.db.createApprovals(
            run.id,
            [
              {
                id: rowId,
                interruptionIndex: index,
                toolName: name,
                argsJson: JSON.stringify(args),
                summaryJson: JSON.stringify(preview),
                expiresAt,
              },
            ],
            now()
          )
          rows.push(deps.db.getApproval(rowId, run.id) as ApprovalRow)
          approvalItems.push({ decisionId: rowId, title: preview.title, detail: preview.detail })
        }
        const card = approvalCard(rows)
        const partial = cleanReply(accumulated)
        deps.db.updateRun(run.id, {
          status: 'waiting_approval',
          stateJson: stream.state.toString(),
          outputText: partial || null,
          heartbeatAt: now(),
          updatedAt: now(),
        })
        if (partial || card)
          deps.db.addMessage({
            id: crypto.randomUUID(),
            conversationId: run.conversationId,
            role: 'assistant',
            text: partial,
            cardJson: card ? JSON.stringify(card) : null,
            runId: run.id,
            now: now(),
          })
        if (card) deps.hub.append(run.id, 'approval', { approval: card }, now())
        else deps.hub.append(run.id, 'approval', { approval: null }, now())
        return
      }

      const text = cleanReply(
        typeof stream.finalOutput === 'string' && stream.finalOutput
          ? stream.finalOutput
          : accumulated || '好了。'
      )
      const usage = usageOf(stream.state)
      deps.db.addMessage({
        id: crypto.randomUUID(),
        conversationId: run.conversationId,
        role: 'assistant',
        text,
        cardJson: null,
        runId: run.id,
        now: now(),
      })
      deps.db.updateRun(run.id, {
        status: 'completed',
        outputText: text,
        stateJson: null,
        usageJson: JSON.stringify(usage),
        heartbeatAt: now(),
        updatedAt: now(),
      })
      deps.db.addUsage({
        actorId: run.actorId,
        spaceId: run.spaceId,
        day: day(now()),
        modelCalls: usage.requests,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
      })
      const space = await deps.store.get(run.spaceId).catch(() => null)
      deps.hub.append(run.id, 'completed', { text, usage, spaceRevision: space?.revision }, now())
    } catch (error) {
      flush()
      await persistError(run, error, signal)
    }
  }

  async function executeIntake(run: RunRow, signal?: AbortSignal) {
    const { context } = await contextFor(run)
    const input = parseJson<{ text?: string; photo?: string; photoKind?: IntakeKind }>(
      run.inputJson,
      {}
    )
    const photo = input.photo || ''
    try {
      const match = photo.match(PHOTO_PATH)
      if (!match || match[1] !== run.spaceId || match[2] !== run.actorId)
        throw agentError('FORBIDDEN', '请先上传自己的照片')
      const buffer = await deps.storage.read(photo)
      if (!Buffer.isBuffer(buffer) || !buffer.length) throw agentError('INVALID', '图片读取失败')
      if (buffer.length > 6 * 1024 * 1024) throw agentError('CAPACITY', '图片不能超过 6MB')
      const mime = photoMime(buffer)
      if (!mime) throw agentError('INVALID', '只支持 JPEG、PNG 和 WebP 图片')
      deps.hub.append(
        run.id,
        'step',
        { tool: 'photo', phase: 'start', title: '正在看照片…' },
        now()
      )
      const result = await deps.runPhoto(
        [
          {
            role: 'user',
            content: [
              {
                type: 'input_text',
                text:
                  input.text ||
                  (input.photoKind === 'recipe'
                    ? '请把这张照片整理成一份菜谱草稿。'
                    : '请列出照片里的食材名称。'),
              },
              {
                type: 'input_image',
                image: 'data:' + mime + ';base64,' + buffer.toString('base64'),
              },
            ],
          },
        ],
        context,
        input.photoKind || 'stock',
        signal
      )
      const output = result.output
      const draftId = crypto.randomUUID()
      deps.db.createDraft({
        id: draftId,
        spaceId: run.spaceId,
        actorId: run.actorId,
        photo,
        draftJson: JSON.stringify(output),
        now: now(),
      })
      const card: AgentCard =
        'recipe' in output
          ? {
              type: 'recipeDraft',
              draftId,
              title: '菜谱草稿',
              recipe: { ...output.recipe, photo },
              checks: output.checks,
            }
          : {
              type: 'stockDraft',
              draftId,
              title: '核对食材',
              items: output.items,
              checks: output.checks,
            }
      const text =
        'recipe' in output
          ? '描述和做法可以改，核对后再保存。'
          : output.items.length
            ? '核对一下食材名，再保存。'
            : '没看清食材，可以直接填名称。'
      deps.db.addMessage({
        id: crypto.randomUUID(),
        conversationId: run.conversationId,
        role: 'assistant',
        text,
        cardJson: JSON.stringify(card),
        runId: run.id,
        now: now(),
      })
      const usage = result.usage
      deps.db.updateRun(run.id, {
        status: 'completed',
        outputText: text,
        usageJson: JSON.stringify(usage),
        heartbeatAt: now(),
        updatedAt: now(),
      })
      deps.db.addUsage({
        actorId: run.actorId,
        spaceId: run.spaceId,
        day: day(now()),
        modelCalls: usage.requests,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
      })
      deps.hub.append(run.id, 'card', { card }, now())
      deps.hub.append(run.id, 'completed', { text, usage }, now())
    } catch (error) {
      await persistError(run, error, signal)
    }
  }

  async function start(actorId: string, spaceId: string, data: Record<string, unknown>) {
    const text = typeof data.text === 'string' ? data.text.trim() : ''
    const photo = typeof data.photo === 'string' ? data.photo : ''
    const photoKind: IntakeKind = data.photoKind === 'recipe' ? 'recipe' : 'stock'
    const mealId = typeof data.mealId === 'string' ? data.mealId : ''
    const previousProposalId =
      typeof data.previousProposalId === 'string' ? data.previousProposalId.slice(0, 100) : ''
    if (!text && !photo) throw agentError('INVALID', '说点什么，或者发一张照片')
    if (text.length > 2000) throw agentError('INVALID', '一次最多说 2000 字')
    if (photo && !PHOTO_PATH.test(photo)) throw agentError('FORBIDDEN', '请先上传自己的照片')
    const space = await deps.store.get(spaceId)
    memberOf(space, actorId)
    const clientRequestId =
      typeof data.clientRequestId === 'string' && data.clientRequestId
        ? data.clientRequestId.slice(0, 100)
        : crypto.randomUUID()
    const old = deps.db.getRunByClientRequestId(actorId, clientRequestId)
    if (old) {
      if (old.spaceId !== spaceId) throw agentError('CONFLICT', '这个请求标识已用于另一张餐桌')
      return {
        run: publicRun(old),
        conversation: publicConversation(
          deps.db.getConversation(old.conversationId, spaceId, actorId)
        ),
      }
    }
    if (mealId && activeMeal(space, now(), mealId)?.id !== mealId)
      throw agentError('CONFLICT', '这顿饭的安排变了，刷新后再说一次')
    if (deps.dailyRuns > 0) {
      const usage = deps.db.getUsage(actorId, spaceId, day(now()))
      if (usage.runs >= deps.dailyRuns)
        throw agentError('QUOTA', '今天的对话次数用完了，可以先用页面里的功能')
    }
    let conversation = null as ReturnType<AgentStore['getConversation']> | null
    if (typeof data.conversationId === 'string' && data.conversationId)
      conversation = deps.db.getConversation(data.conversationId, spaceId, actorId)
    else if (data.newConversation !== true) {
      const list = deps.db.listConversations(spaceId, actorId)
      conversation = list[0] || null
    }
    if (!conversation) {
      const id = crypto.randomUUID()
      conversation = deps.db.createConversation({
        id,
        spaceId,
        actorId,
        title: titleOf(text || (photoKind === 'recipe' ? '照片菜谱' : '拍照记食材')),
        agentVersion: deps.agentVersion,
        now: now(),
      })
    }
    const runId = crypto.randomUUID(),
      inputJson = JSON.stringify({
        text,
        photo,
        photoKind,
        ...(mealId ? { mealId } : {}),
        ...(previousProposalId ? { previousProposalId } : {}),
        ...(data.weather && typeof data.weather === 'object' ? { weather: data.weather } : {}),
      })
    deps.db.createRun({
      id: runId,
      conversationId: conversation.id,
      spaceId,
      actorId,
      status: 'running',
      inputJson,
      agentVersion: deps.agentVersion,
      clientRequestId,
      retryOf: null,
      now: now(),
    })
    deps.db.addMessage({
      id: crypto.randomUUID(),
      conversationId: conversation.id,
      role: 'user',
      text: text || (photoKind === 'recipe' ? '整理这张照片的菜谱' : '记下照片里的食材'),
      cardJson: null,
      runId,
      now: now(),
    })
    if (deps.dailyRuns > 0) deps.db.addUsage({ actorId, spaceId, day: day(now()), runs: 1 })
    deps.hub.append(runId, 'run.started', { runId, conversationId: conversation.id }, now())
    launch(runId, async (signal) => {
      const run = deps.db.getRun(runId)
      if (!run) return
      if (photo) await executeIntake(run, signal)
      else await executeConcierge(runId, undefined, signal)
    })
    return {
      run: publicRun(deps.db.getRun(runId) as RunRow),
      conversation: publicConversation(conversation),
    }
  }

  function expireApproval(run: RunRow): RunRow {
    if (run.status !== 'waiting_approval') return run
    const pending = deps.db.listPendingApprovals(run.id)
    const nowValue = now()
    const expired = pending.length
      ? pending.some((row) => row.expiresAt <= nowValue)
      : nowValue - run.updatedAt >= 10 * 60000
    if (!expired) return run
    const update = {
      status: 'interrupted' as const,
      stateJson: null,
      errorCode: 'APPROVAL_EXPIRED',
      errorMessage: '这次确认过期了，想继续可以再说一次',
      updatedAt: nowValue,
    }
    deps.db.updateRun(run.id, update)
    deps.hub.append(
      run.id,
      'failed',
      { code: update.errorCode, message: update.errorMessage },
      nowValue
    )
    return { ...run, ...update }
  }

  async function approve(actorId: string, spaceId: string, data: Record<string, unknown>) {
    const runId = String(data.runId || '')
    const stored = deps.db.getRun(runId, spaceId, actorId)
    if (!stored) throw agentError('NOT_FOUND', '找不到这次对话')
    const run = expireApproval(stored)
    if (run.status !== 'waiting_approval' || !run.stateJson)
      throw agentError('APPROVAL_EXPIRED', run.errorMessage || '这个确认已经处理过了')
    if (run.agentVersion !== deps.agentVersion) {
      deps.db.updateRun(run.id, {
        status: 'failed',
        errorCode: 'GRAPH_VERSION_MISMATCH',
        errorMessage: '这次确认来自旧版本，请重新发起',
        updatedAt: now(),
      })
      throw agentError('GRAPH_VERSION_MISMATCH', '这次确认来自旧版本，请重新发起')
    }
    const pending = deps.db.listPendingApprovals(runId)
    if (!pending.length) throw agentError('APPROVAL_EXPIRED', '这个确认已经过期了')
    const decisions = data.decisions as Record<string, unknown> | undefined
    if (!decisions || typeof decisions !== 'object') throw agentError('INVALID', '请确认每一项操作')
    for (const row of pending) {
      if (!Object.prototype.hasOwnProperty.call(decisions, row.id))
        throw agentError('INVALID', '请确认每一项操作')
      if (typeof decisions[row.id] !== 'boolean') throw agentError('INVALID', '请确认每一项操作')
      if (!deps.db.consumeApproval(row.id, runId, decisions[row.id] ? 'approve' : 'reject', now()))
        throw agentError('APPROVAL_EXPIRED', '这个确认已经处理过了')
    }
    const { context } = await contextFor(run)
    let state
    try {
      state = await RunState.fromStringWithContext(
        deps.concierge,
        run.stateJson,
        new RunContext(context),
        { contextStrategy: 'replace' }
      )
    } catch {
      deps.db.updateRun(run.id, {
        status: 'failed',
        errorCode: 'GRAPH_VERSION_MISMATCH',
        errorMessage: '这次确认来自旧版本，请重新发起',
        updatedAt: now(),
      })
      throw agentError('GRAPH_VERSION_MISMATCH', '这次确认来自旧版本，请重新发起')
    }
    const interruptions = state.getInterruptions()
    const ordered = [...pending].sort((a, b) => a.interruptionIndex - b.interruptionIndex)
    for (const [index, item] of interruptions.entries()) {
      const row = ordered[index]
      if (!row) continue
      if (decisions[row.id]) state.approve(item)
      else state.reject(item, { message: '用户选择先不执行这个操作。' })
    }
    deps.db.updateRun(run.id, {
      status: 'running',
      stateJson: null,
      errorCode: null,
      errorMessage: null,
      heartbeatAt: now(),
      updatedAt: now(),
    })
    deps.hub.append(
      run.id,
      'step',
      { tool: 'approval', phase: 'done', title: '已确认，继续处理…' },
      now()
    )
    launch(run.id, (signal) => executeConcierge(run.id, state, signal))
    return { run: publicRun(deps.db.getRun(run.id) as RunRow) }
  }

  async function cancel(actorId: string, spaceId: string, data: Record<string, unknown>) {
    const run = deps.db.getRun(String(data.runId || ''), spaceId, actorId)
    if (!run) throw agentError('NOT_FOUND', '找不到这次对话')
    if (TERMINAL.includes(run.status)) return { run: publicRun(run) }
    active.get(run.id)?.controller.abort()
    deps.db.updateRun(run.id, {
      status: 'cancelled',
      errorCode: 'RUN_CANCELLED',
      errorMessage: '这次先停下了',
      updatedAt: now(),
    })
    deps.hub.append(run.id, 'cancelled', { message: '这次先停下了' }, now())
    return { run: publicRun(deps.db.getRun(run.id) as RunRow) }
  }

  function quickResult(
    actorId: string,
    spaceId: string,
    data: Record<string, unknown>,
    card: AgentCard,
    at: number
  ) {
    const conversationId = typeof data.conversationId === 'string' ? data.conversationId : ''
    if (conversationId) {
      try {
        const conversation = deps.db.getConversation(conversationId, spaceId, actorId)
        deps.db.addMessage({
          id: crypto.randomUUID(),
          conversationId: conversation.id,
          role: 'assistant',
          text: '',
          cardJson: JSON.stringify(card),
          runId: null,
          now: at,
        })
        deps.db.touchConversation(conversation.id, at)
      } catch {
        /* 快捷卡片落库失败不影响本次展示 */
      }
    }
    return { card }
  }

  async function quick(actorId: string, spaceId: string, data: Record<string, unknown>) {
    const action = String(data.action || '')
    const space = await deps.store.get(spaceId)
    memberOf(space, actorId)
    const nowValue = now()
    if (action === 'today') {
      const snapshot = buildSnapshot(space, nowValue)
      return quickResult(
        actorId,
        spaceId,
        data,
        {
          type: 'context',
          title: snapshot.meal ? snapshot.meal.name : '今天还没安排',
          lines: [
            snapshot.meal
              ? `${snapshot.meal.diners} 位家人 · ${snapshot.meal.servings} 人份`
              : '可以先看看家里有什么，再决定吃什么。',
            `家里登记了 ${snapshot.pantryCount} 种食材`,
          ],
          ...(snapshot.meal ? { mealId: snapshot.meal.id } : {}),
        } satisfies AgentCard,
        nowValue
      )
    }
    if (action === 'inventory') {
      const items = pantryItems(space, nowValue).filter((item) => item.present)
      return quickResult(
        actorId,
        spaceId,
        data,
        {
          type: 'inventory',
          title: '家里有的食材',
          items,
        },
        nowValue
      )
    }
    if (action === 'recent') {
      const meals = space.meals
        .filter((meal) => meal.status === 'completed')
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 5)
      return quickResult(
        actorId,
        spaceId,
        data,
        {
          type: 'context',
          title: '最近吃过的',
          lines: meals.length
            ? meals.map(
                (meal) =>
                  `${meal.date} ${meal.name}：${(meal.dishes || []).map((dish) => dish.name).join('、')}`
              )
            : ['还没有完成的用餐记录'],
        } satisfies AgentCard,
        nowValue
      )
    }
    throw agentError('INVALID', '这个快捷操作暂不支持')
  }

  async function applyProposal(actorId: string, spaceId: string, data: Record<string, unknown>) {
    const proposal = deps.db.getProposal(String(data.proposalId || ''), spaceId, actorId)
    if (!proposal) throw agentError('NOT_FOUND', '这份搭配已经过期了')
    const plan = readMealPlan(proposal)
    if (!plan || plan.dishes.some((dish) => !dish.key))
      throw agentError('CONFLICT', '请重新搭配一次')
    const { input, dishes: choices } = plan

    const keys = data.dishIds === undefined ? choices.map((dish) => dish.key) : data.dishIds
    if (
      !Array.isArray(keys) ||
      !keys.length ||
      keys.some((key) => !choices.some((dish) => dish.key === key))
    )
      throw agentError('INVALID', '请选择这份搭配里的菜')
    const selected = choices.filter((dish) => keys.includes(dish.key))
    const proposalKeys = selected.map((dish) => dish.key)
    const requestId = 'agent-plan:' + proposal.id
    const out = await deps.store.update(spaceId, (space: Space) => {
      memberOf(space, actorId)
      const receipt = space.receipts[actorId + ':meal.applyPlan:' + requestId] as
        | { fingerprint: string; result: unknown }
        | undefined
      if (receipt) {
        const original = parseJson<{ proposalKeys?: string[] }>(receipt.fingerprint, {})
        if (stableJson(original.proposalKeys) !== stableJson(proposalKeys))
          throw agentError('CONFLICT', '这份搭配已经用过了')
        return { space, result: receipt.result }
      }
      if (proposal.status !== 'open' || proposal.expiresAt < now())
        throw agentError('CONFLICT', '这份搭配已经用过或过期了，请重新搭配')
      const nowValue = now()
      const date = input.date || day(nowValue)
      const name = input.mealName || plan.mealName || mealSlot(nowValue)
      const meal = proposal.mealId
        ? mealOf(space, proposal.mealId)
        : findOpenMeal(space, date, name)
      if (input.date && (meal?.date || date) < day(nowValue))
        throw agentError('CONFLICT', '这份搭配是之前的，可以重新说这顿想怎么吃')
      const contextInput = meal && input.date ? { ...input, mealId: meal.id } : input
      if (
        planContextHash(assistantContext(space, actorId, contextInput, nowValue)) !==
        proposal.contextHash
      )
        throw agentError('CONFLICT', '这顿饭的菜谱、食材或就餐资料变了，请重新搭配')
      const dishes = selected.map((dish) => {
        if (dish.id) return { id: dish.id }
        const existing = meal?.candidates?.find(
          (candidate) =>
            candidate.name === dish.recipe?.name &&
            candidate.description === dish.recipe?.description &&
            stableJson(candidate.steps) === stableJson(dish.recipe?.steps)
        )
        const id = existing?.id || 'ai-' + proposal.id + '-' + dish.key
        return {
          id,
          ...(existing
            ? {}
            : {
                recipe: {
                  ...dish.recipe,
                  id,
                  photo: '',
                  simple: true,
                  category: dish.recipe?.category || '其他',
                },
              }),
        }
      })
      const commandData = {
        dishIds: dishes.map((dish) => dish.id),
        recipes: dishes.flatMap((dish) => (dish.recipe ? [dish.recipe] : [])),
        avoids: [
          ...new Set([
            ...(meal?.avoids || []),
            ...(input.avoids || []),
            ...intentAvoids(input.text || ''),
          ]),
        ],
        allergies: [...new Set([...(meal?.allergies || []), ...(input.allergies || [])])],
        mealPreference: input.mealPreference,
        addToSelection: true,
        proposalKeys,
        requestId,
        ...(meal
          ? {
              mealId: meal.id,
              revision: meal.revision,
              planServings: input.date ? input.servings : undefined,
            }
          : {
              diners: input.diners,
              servings: input.servings ?? input.diners?.length,
              date,
              name,
            }),
      }
      const result = execute(space, actorId, 'meal.applyPlan', commandData, deps.makeEnv())
      if (Buffer.byteLength(JSON.stringify(result.space), 'utf8') >= 900000)
        throw agentError('CAPACITY', '餐桌内容较多，请先整理历史记录')
      return result
    })
    deps.db.markProposalApplied(proposal.id, now())
    return { space: out.space, result: out.result }
  }

  async function getRun(actorId: string, spaceId: string, data: Record<string, unknown>) {
    let run = deps.db.getRun(String(data.runId || ''), spaceId, actorId)
    if (!run) throw agentError('NOT_FOUND', '找不到这次对话')
    if (run.status === 'running' && now() - (run.heartbeatAt || run.updatedAt) > 5 * 60000) {
      deps.db.updateRun(run.id, {
        status: 'interrupted',
        errorCode: 'RUN_INTERRUPTED',
        errorMessage: '这次对话中断了，可以再试一次',
        updatedAt: now(),
      })
      run = deps.db.getRun(run.id, spaceId, actorId) as RunRow
    }
    return { run: publicRun(expireApproval(run)) }
  }

  async function getConversation(actorId: string, spaceId: string, data: Record<string, unknown>) {
    const space = await deps.store.get(spaceId)
    memberOf(space, actorId)
    const conversation = deps.db.getConversation(
      String(data.conversationId || ''),
      spaceId,
      actorId
    )
    const messages = deps.db.listMessages(conversation.id, 100).map((row) => {
      const message = messageWire(row)
      if (message.card?.type !== 'plan') return message
      const receipt = space.receipts[
        actorId + ':meal.applyPlan:agent-plan:' + message.card.proposalId
      ] as { result: unknown } | undefined
      if (typeof receipt?.result === 'string') message.card.appliedMealId = receipt.result
      return message
    })
    const runs = deps.db.listRuns(conversation.id).reverse().map(expireApproval)
    const activeRun = runs.find((run) => ['running', 'waiting_approval'].includes(run.status))
    return {
      conversation: publicConversation(conversation),
      messages,
      ...(activeRun ? { run: publicRun(activeRun) } : {}),
    }
  }

  async function listConversations(actorId: string, spaceId: string) {
    const rows = deps.db.listConversations(spaceId, actorId)
    return { conversations: rows.map((row) => publicConversation(row)) }
  }

  async function handle(action: string, body: Record<string, unknown>, actorId: string) {
    const data =
      body.data && typeof body.data === 'object' && !Array.isArray(body.data)
        ? (body.data as Record<string, unknown>)
        : {}
    const spaceId = String(body.spaceId || data.spaceId || '')
    if (!spaceId) throw agentError('INVALID', '缺少餐桌信息')
    switch (action) {
      case 'agent.conversations.list':
        return listConversations(actorId, spaceId)
      case 'agent.conversations.get':
        return getConversation(actorId, spaceId, data)
      case 'agent.runs.start':
        return start(actorId, spaceId, data)
      case 'agent.runs.get':
        return getRun(actorId, spaceId, data)
      case 'agent.runs.approve':
        return approve(actorId, spaceId, data)
      case 'agent.runs.cancel':
        return cancel(actorId, spaceId, data)
      case 'agent.quick':
        return quick(actorId, spaceId, data)
      case 'agent.intake':
        return start(actorId, spaceId, {
          ...data,
          photo: data.photo,
        })
      case 'agent.proposals.apply':
        return applyProposal(actorId, spaceId, data)
      default:
        throw agentError('UNKNOWN_ACTION', '不支持的对话接口')
    }
  }

  async function stream(req: IncomingMessage, res: ServerResponse, url: URL, actorId: string) {
    const runId = String(url.searchParams.get('runId') || '')
    const spaceId = String(url.searchParams.get('spaceId') || '')
    const after = Number(url.searchParams.get('after') || 0) || 0
    const run = deps.db.getRun(runId, spaceId, actorId)
    if (!run) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(
        JSON.stringify({ ok: false, error: { code: 'NOT_FOUND', message: '找不到这次对话' } })
      )
      return
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    })
    res.flushHeaders?.()
    let last = after
    let closed = false
    const send = (event: RunEventRow) => {
      if (closed || event.seq <= last) return
      last = event.seq
      res.write(`id: ${event.seq}\nevent: ${event.type}\ndata: ${event.payloadJson}\n\n`)
    }
    const unsubscribe = deps.hub.subscribe(runId, send)
    for (const event of deps.hub.readAfter(runId, after)) send(event)
    const heartbeat = setInterval(() => {
      if (!closed) res.write(': ping\n\n')
    }, 15000)
    const cleanup = () => {
      if (closed) return
      closed = true
      clearInterval(heartbeat)
      unsubscribe()
      res.end()
    }
    req.on('close', cleanup)
    res.on('close', cleanup)
    if (TERMINAL.includes(run.status) || run.status === 'waiting_approval') {
      setTimeout(cleanup, 100)
    }
  }

  async function waitForIdle() {
    await Promise.allSettled([...active.values()].map((item) => item.promise))
  }

  function close() {
    for (const item of active.values()) item.controller.abort()
    deps.db.close()
  }

  return { handle, stream, waitForIdle, close }
}

export function createRuntime(options: RuntimeOptions): AgentRuntime {
  const env = options.env
  const now = options.now || (() => Date.now())
  const agentModel =
    env.AI_AGENT_MODEL || env.AI_ASSISTANT_MODEL || env.AI_REVIEW_MODEL || env.AI_MODEL || ''
  const plannerModel = env.AI_PLANNER_MODEL || agentModel
  const photoModel = env.AI_VISION_MODEL || env.AI_MODEL || agentModel
  const models = options.models
  const enabled =
    env.AGENT_ENABLED === '1' && (!!models || !!(agentModel && env.AI_BASE_URL && env.AI_API_KEY))
  if (!enabled) {
    const disabled = async () => {
      throw Object.assign(new Error('对话服务暂不可用，可以先用页面里的功能'), {
        code: 'AGENT_DISABLED',
      })
    }
    return {
      enabled: false,
      handle: disabled,
      stream: async (_req, res) => {
        res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(
          JSON.stringify({
            ok: false,
            error: { code: 'AGENT_DISABLED', message: '对话服务暂不可用' },
          })
        )
      },
      waitForIdle: async () => {},
      close: () => {},
    }
  }
  const { AgentStore } = require('./db') as typeof import('./db')
  const { RunEventHub } = require('./events') as typeof import('./events')
  const { createAgents } = require('./agents') as typeof import('./agents')
  const { createTools } = require('./tools') as typeof import('./tools')
  const { OpenAIProvider } =
    require('@openai/agents-openai') as typeof import('@openai/agents-openai')
  const { setDefaultModelProvider } =
    require('@openai/agents-core') as typeof import('@openai/agents-core')
  const dbPath = env.AGENT_DB_PATH
    ? path.resolve(options.dataDir, env.AGENT_DB_PATH)
    : path.join(options.dataDir, 'agent.db')
  const db = new AgentStore(dbPath)
  db.markStaleRuns(now(), now() - 5 * 60000)
  try {
    db.cleanup(now())
  } catch {
    /* 清理失败不影响服务启动 */
  }
  const hub = new RunEventHub(db)
  const provider =
    env.AI_API_KEY && env.AI_BASE_URL
      ? new OpenAIProvider({
          apiKey: env.AI_API_KEY,
          baseURL: env.AI_BASE_URL,
          useResponses: false,
        })
      : null
  if (provider) setDefaultModelProvider(provider)
  const runner = new Runner({
    ...(provider ? { modelProvider: provider } : {}),
    tracingDisabled: true,
    modelSettings: { retry: retrySettings() },
  })
  const auxRunner = new Runner({
    ...(provider ? { modelProvider: provider } : {}),
    tracingDisabled: true,
    modelSettings: { retry: retrySettings() },
  })
  async function runPlanner(contextData: unknown, signal?: AbortSignal): Promise<PlannerOutput> {
    const captured: { plan?: PlanOutput } = {}
    const submit = tool({
      name: 'submit_plan',
      description: '提交最终整餐方案。必须调用一次，参数就是完整方案。',
      parameters: PlanSchema,
      timeoutMs: 10000,
      execute: async (args) => {
        captured.plan = args
        return 'submitted'
      },
    })
    const plannerAgent = new Agent({
      name: 'Planner',
      model: models?.planner || plannerModel,
      instructions: plannerInstructions,
      tools: [submit],
      toolUseBehavior: 'stop_on_first_tool',
      modelSettings: {
        temperature: 0.4,
        maxTokens: 3000,
        timeoutMs: 90000,
        parallelToolCalls: false,
        toolChoice: 'submit_plan' as const,
        providerData: { enable_thinking: false },
      },
    })
    await auxRunner.run(plannerAgent, JSON.stringify(contextData), { maxTurns: 2, signal })
    const { plan } = captured
    if (!plan) throw agentError('AI_FORMAT', '模型没有提交方案，请再试一次')
    const dishes: PlannerOutput['dishes'] = []
    for (const draft of plan.dishes) {
      const reason = draft.reason || undefined
      if (draft.id) {
        dishes.push({ id: draft.id, reason })
        continue
      }
      const recipe = SimpleRecipeSchema.safeParse({
        ...draft.recipe,
        category: draft.recipe?.category?.trim() || undefined,
      })
      if (recipe.success) dishes.push({ recipe: recipe.data, reason })
    }
    return {
      summary: plan.summary || '这样搭一桌',
      checks: plan.checks ?? [],
      dishes,
    }
  }

  async function runPhoto(
    input: unknown[],
    context: AppContext,
    kind: IntakeKind,
    signal?: AbortSignal
  ): Promise<{ output: IntakeOutput; usage: ReturnType<typeof usageOf> }> {
    let captured: IntakeOutput | null = null
    const submit =
      kind === 'recipe'
        ? tool({
            name: 'submit_recipe',
            description: '提交一句描述和 3–5 步做法。必须调用一次。',
            parameters: RecipePhotoSchema,
            execute: async (args) => {
              captured = args
              return 'submitted'
            },
          })
        : tool({
            name: 'submit_stock',
            description: '提交照片里识别到的食材草稿。必须调用一次，参数就是完整草稿。',
            parameters: PhotoSchema,
            timeoutMs: 10000,
            execute: async (args) => {
              captured = args
              return 'submitted'
            },
          })
    const photoAgent = new Agent({
      name: 'PhotoIntake',
      model: models?.photo || photoModel,
      instructions: kind === 'recipe' ? recipePhotoInstructions : photoInstructions,
      tools: [submit],
      toolUseBehavior: 'stop_on_first_tool',
      modelSettings: {
        temperature: 0.3,
        maxTokens: 2200,
        timeoutMs: 60000,
        parallelToolCalls: false,
        toolChoice: submit.name,
        providerData: { enable_thinking: false },
      },
    })
    const result = await auxRunner.run(photoAgent, input as any, {
      maxTurns: 2,
      context: new RunContext(context),
      signal,
    })
    if (!captured) throw agentError('AI_FORMAT', '没能整理出草稿，请再试一次')
    return { output: captured, usage: usageOf(result.state) }
  }

  const tools = createTools({
    store: options.store,
    db,
    hub,
    env: options.makeEnv,
    now,
    weather: options.weather,
    planMeal: runPlanner,
  })
  const agents = createAgents(
    {
      concierge: models?.concierge || agentModel,
      planner: models?.planner || plannerModel,
      photo: models?.photo || photoModel,
    },
    tools
  )
  const service = createAgentService({
    store: options.store,
    storage: options.storage,
    weather: options.weather,
    db,
    hub,
    runner,
    auxRunner,
    concierge: agents.concierge,
    runPhoto,
    env,
    makeEnv: options.makeEnv,
    now,
    dailyRuns: (() => {
      if (env.AGENT_DAILY_RUNS === '0') return 0
      const value = Number(env.AGENT_DAILY_RUNS ?? 60)
      return Number.isFinite(value) && value > 0 ? Math.min(1000, Math.floor(value)) : 60
    })(),
    maxTurns: (() => {
      const value = Number(env.AGENT_MAX_TURNS ?? 8)
      return Number.isFinite(value) && value > 0 ? Math.min(20, Math.floor(value)) : 8
    })(),
    agentVersion: env.AGENT_VERSION || 'agent-1',
  })
  const cleanupTimer = setInterval(() => {
    try {
      db.cleanup(now())
    } catch {
      /* 周期清理失败不影响对话 */
    }
  }, 6 * 3600000)
  cleanupTimer.unref?.()
  return {
    enabled: true,
    handle: service.handle,
    stream: service.stream,
    waitForIdle: service.waitForIdle,
    close: () => {
      clearInterval(cleanupTimer)
      service.close()
    },
  }
}
