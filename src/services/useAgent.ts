import { useEffect, useRef, useState } from 'react'
import Taro, { useDidHide, useDidShow } from '@tarojs/taro'
import { usePlanner, useSpace } from './context'
import type {
  AgentApproval,
  AgentCard,
  AgentConversation,
  AgentEvent,
  AgentMessage,
  AgentRun,
  AgentRunInput,
  AgentToolCall,
  AgentStreamHandlers,
} from '../domain/agent'
import { newId } from './ids'

const TERMINAL = ['completed', 'failed', 'cancelled', 'interrupted']
const CARD_TYPES = [
  'context',
  'inventory',
  'shortages',
  'plan',
  'stockDraft',
  'recipeDraft',
  'receipt',
  'approval',
  'error',
]
const SUCCESS = 'completed'
type TextContext = Pick<AgentRunInput, 'mealId' | 'previousProposalId' | 'weather'>

function isTerminal(status: string) {
  return TERMINAL.includes(status)
}
function isActive(status?: string) {
  return status === 'running' || status === 'waiting_approval'
}
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}
function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}
function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}
function errorMessage(error: unknown) {
  const message = (error as Error)?.message
  return typeof message === 'string' && message ? message : '网络不太顺，稍后再试'
}
function toolCallOf(data: unknown): AgentToolCall | null {
  const row = record(data)
  const tool = text(row.tool)
  const phase = row.phase === 'done' ? 'done' : row.phase === 'start' ? 'start' : ''
  if (!tool || !phase) return null
  return { id: tool + ':' + phase, tool, title: text(row.title) || tool, phase }
}

function stepText(data: unknown) {
  if (typeof data === 'string') return data
  const row = record(data)
  return text(row.title) || text(row.text) || text(row.message)
}
function tokenText(data: unknown) {
  if (typeof data === 'string') return data
  const row = record(data)
  const delta = row.delta
  return (
    text(row.text) ||
    text(row.token) ||
    (typeof delta === 'string' ? delta : text(record(delta).text))
  )
}
function runOf(data: unknown): AgentRun | null {
  if (!data || typeof data !== 'object') return null
  const row = record(data)
  const value = row.run && typeof row.run === 'object' ? record(row.run) : row
  return typeof value.id === 'string' && typeof value.status === 'string'
    ? (value as unknown as AgentRun)
    : null
}
function cardOf(data: unknown): AgentCard | null {
  if (!data || typeof data !== 'object') return null
  const row = record(data)
  if (typeof row.type === 'string' && CARD_TYPES.includes(row.type)) return data as AgentCard
  return row.card ? cardOf(row.card) : null
}
function approvalOf(data: unknown): AgentApproval | null {
  if (!data || typeof data !== 'object') return null
  const row = record(data)
  const source = row.approval && typeof row.approval === 'object' ? record(row.approval) : row
  const items = Array.isArray(source.items)
    ? source.items.map((item) => {
        const value = record(item)
        return {
          decisionId: text(value.decisionId),
          title: text(value.title) || '确认这件事',
          detail: text(value.detail),
        }
      })
    : []
  if (!items.length || !items.every((item) => item.decisionId)) return null
  return {
    id: text(source.id) || text(source.approvalId) || text(row.approvalId),
    items,
    confirmLabel: text(source.confirmLabel) || '确认',
    cancelLabel: text(source.cancelLabel) || '先不做',
    expiresAt: count(source.expiresAt) || Date.now() + 5 * 60000,
  }
}
function cardKey(card: AgentCard) {
  switch (card.type) {
    case 'plan':
      return 'plan:' + card.proposalId
    case 'stockDraft':
      return 'stock:' + card.draftId
    case 'recipeDraft':
      return 'recipe:' + card.draftId
    case 'approval':
      return 'approval:' + card.approvalId
    case 'error':
      return 'error:' + card.title + ':' + card.message
    case 'context':
    case 'receipt':
      return card.type + ':' + card.title + ':' + card.lines.join('|')
    case 'inventory':
    case 'shortages':
      return card.type + ':' + card.title + ':' + card.items.map((item) => item.name).join('|')
    default:
      return 'card'
  }
}
function sortConversations(list: AgentConversation[]) {
  return [...list].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
}
let localSeq = 0
function localId(prefix: string) {
  localSeq++
  return prefix + '-' + Date.now().toString(36) + '-' + localSeq
}

/**
 * 首页对话：会话列表、消息、run、SSE 与轮询回退。
 * 页面隐藏时断开事件流，返回前台后从最后一个 seq 继续。
 */
export function useAgentChat() {
  const p = usePlanner()
  const s = useSpace()
  const scope = p.session.actorId + ':' + s.id
  const storageKey = 'agent-conversation:' + scope
  const [conversations, setConversations] = useState<AgentConversation[]>([])
  const [conversationId, setConversationId] = useState('')
  const [messages, setMessages] = useState<AgentMessage[]>([])
  const [run, setRun] = useState<AgentRun | null>(null)
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [statusText, setStatusText] = useState('')
  const [toolCalls, setToolCalls] = useState<AgentToolCall[]>([])
  const [streamingId, setStreamingId] = useState('')
  const [photos, setPhotos] = useState<Record<string, string>>({})
  const [applied, setApplied] = useState<Record<string, string>>({})
  const [canRetry, setCanRetry] = useState(false)
  const mounted = useRef(true)
  const visible = useRef(true)
  const scopeRef = useRef(scope)
  scopeRef.current = scope
  const runRef = useRef<AgentRun | null>(null)
  runRef.current = run
  const conversationRef = useRef('')
  conversationRef.current = conversationId
  const loadSeq = useRef(0)
  const detailSeq = useRef(0)
  const closeStreamRef = useRef<null | (() => void)>(null)
  const streamRunRef = useRef('')
  const lastSeqRef = useRef(0)
  const failuresRef = useRef(0)
  const terminalRef = useRef(false)
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const tokenBufferRef = useRef('')
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const streamingMsgRef = useRef('')
  const cardKeysRef = useRef(new Set<string>())
  const lastInputRef = useRef<{
    text?: string
    photo?: string
    photoKind?: 'stock' | 'recipe'
    context?: TextContext
    clientRequestId?: string
  } | null>(null)
  const newConversationRef = useRef(false)

  function alive(seq: number, requestedScope: string) {
    return mounted.current && loadSeq.current === seq && scopeRef.current === requestedScope
  }
  function rememberConversation(id: string, key = storageKey) {
    conversationRef.current = id
    setConversationId(id)
    try {
      if (id) Taro.setStorageSync(key, id)
      else Taro.removeStorageSync(key)
    } catch {
      /* 本机空间不足时仍可继续当前对话 */
    }
  }
  function closeStream() {
    const close = closeStreamRef.current
    closeStreamRef.current = null
    streamRunRef.current = ''
    if (close) close()
  }
  function stopPolling() {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current)
      pollTimerRef.current = null
    }
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current)
      reconnectTimerRef.current = null
    }
  }
  function stopFlush() {
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current)
      flushTimerRef.current = null
    }
    tokenBufferRef.current = ''
  }
  function resetLocal() {
    loadSeq.current++
    detailSeq.current++
    closeStream()
    stopPolling()
    stopFlush()
    streamingMsgRef.current = ''
    cardKeysRef.current = new Set()
    lastSeqRef.current = 0
    failuresRef.current = 0
    terminalRef.current = false
    lastInputRef.current = null
    newConversationRef.current = false
    setConversations([])
    rememberConversation('')
    setMessages([])
    setRun(null)
    setLoading(true)
    setSending(false)
    setError('')
    setStatusText('')
    setToolCalls([])
    setStreamingId('')
    setPhotos({})
    setApplied({})
    setCanRetry(false)
  }
  function upsertConversation(conversation: AgentConversation) {
    setConversations((old) => {
      const rest = old.filter((item) => item.id !== conversation.id)
      return sortConversations([conversation, ...rest])
    })
  }
  async function refreshConversations() {
    const requestedScope = scopeRef.current
    try {
      const list = await p.client.listAgentConversations()
      if (mounted.current && scopeRef.current === requestedScope)
        setConversations(sortConversations(list))
    } catch {
      /* 列表刷新失败不打断当前对话 */
    }
  }
  function applyToolCall(call: AgentToolCall) {
    setToolCalls((old) => {
      const next = [...old]
      const index = [...next]
        .reverse()
        .findIndex((item) => item.tool === call.tool && item.phase === 'start')
      if (call.phase === 'done' && index >= 0) {
        const at = next.length - 1 - index
        next[at] = { ...next[at], phase: 'done', title: call.title || next[at].title }
        return next
      }
      return [...next, { ...call, id: call.id + ':' + next.length }].slice(-30)
    })
  }
  function appendCard(card: AgentCard, runId?: string) {
    const key = cardKey(card)
    if (cardKeysRef.current.has(key)) return
    cardKeysRef.current.add(key)
    const message: AgentMessage = {
      id: localId('card'),
      role: 'assistant',
      card,
      runId,
      createdAt: Date.now(),
    }
    setMessages((old) => [...old, message])
  }
  function ensureApprovalMessage(approval: AgentApproval, runId?: string) {
    const card: AgentCard = {
      type: 'approval',
      approvalId: approval.id,
      items: approval.items,
      confirmLabel: approval.confirmLabel,
      cancelLabel: approval.cancelLabel,
      expiresAt: approval.expiresAt,
    }
    setMessages((old) => {
      const index = old.findIndex(
        (message) => message.card?.type === 'approval' && message.card.approvalId === approval.id
      )
      if (index >= 0) return old.map((message, i) => (i === index ? { ...message, card } : message))
      return [
        ...old,
        {
          id: localId('approval'),
          role: 'assistant',
          card,
          runId,
          createdAt: Date.now(),
        },
      ]
    })
    setRun((old) => {
      if (!old) return old
      const exists = old.approvals.some((item) => item.id === approval.id)
      return {
        ...old,
        status: 'waiting_approval',
        approvals: exists
          ? old.approvals.map((item) => (item.id === approval.id ? approval : item))
          : [...old.approvals, approval],
      }
    })
  }
  function seedStreaming(runId: string, value: string) {
    const id = streamingMsgRef.current || localId('stream')
    streamingMsgRef.current = id
    setStreamingId(id)
    setMessages((old) => {
      if (old.some((message) => message.id === id))
        return old.map((message) => (message.id === id ? { ...message, text: value } : message))
      return [...old, { id, role: 'assistant', text: value, runId, createdAt: Date.now() }]
    })
  }
  function flushTokens() {
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current)
      flushTimerRef.current = null
    }
    const value = tokenBufferRef.current
    tokenBufferRef.current = ''
    const id = streamingMsgRef.current
    if (!value || !id) return
    setMessages((old) =>
      old.map((message) =>
        message.id === id ? { ...message, text: (message.text || '') + value } : message
      )
    )
  }
  function queueToken(value: string) {
    if (!value) return
    if (!streamingMsgRef.current) {
      const id = localId('stream')
      streamingMsgRef.current = id
      setStreamingId(id)
      setMessages((old) => [
        ...old,
        {
          id,
          role: 'assistant',
          text: '',
          runId: runRef.current?.id,
          createdAt: Date.now(),
        },
      ])
    }
    tokenBufferRef.current += value
    if (!flushTimerRef.current) flushTimerRef.current = setTimeout(flushTokens, 80)
  }
  function syncRun(next: AgentRun) {
    setRun(next)
    if (next.text) seedStreaming(next.id, next.text)
    next.cards?.forEach((card) => appendCard(card, next.id))
    next.approvals?.forEach((approval) => ensureApprovalMessage(approval, next.id))
  }
  function finishFromRun(next: AgentRun) {
    flushTokens()
    setRun(next)
    if (next.text) {
      if (streamingMsgRef.current) {
        setMessages((old) =>
          old.map((message) =>
            message.id === streamingMsgRef.current ? { ...message, text: next.text } : message
          )
        )
      } else seedStreaming(next.id, next.text)
    }
    next.cards?.forEach((card) => appendCard(card, next.id))
    next.approvals?.forEach((approval) => ensureApprovalMessage(approval, next.id))
    streamingMsgRef.current = ''
    setStreamingId('')
    setStatusText('')
    setSending(false)
    terminalRef.current = true
    closeStream()
    stopPolling()
    if (next.status === SUCCESS) {
      void p.reload()
    } else if (next.status !== 'waiting_approval') {
      const message =
        next.error?.message ||
        (next.status === 'cancelled' ? '已经停下了，想继续就再说一次' : '这次没做成，可以再试一次')
      appendCard(
        {
          type: 'error',
          title: next.status === 'cancelled' ? '已经停下' : '这次没做成',
          message,
          retryable: !!lastInputRef.current,
        },
        next.id
      )
    }
    void refreshConversations()
    if (next.status !== 'cancelled') void refreshDetail()
  }
  async function refreshDetail() {
    const id = conversationRef.current
    if (!id) return
    const token = ++detailSeq.current
    try {
      const detail = await p.client.getAgentConversation(id)
      if (!mounted.current || conversationRef.current !== id || detailSeq.current !== token) return
      setMessages(detail.messages)
      if (detail.run) setRun(detail.run)
    } catch {
      /* 保留本地消息，下次进入再同步 */
    }
  }
  function startPolling(runId: string) {
    stopPolling()
    streamRunRef.current = ''
    const requestedScope = scopeRef.current
    const tick = async () => {
      if (!mounted.current || !visible.current || terminalRef.current) return
      if (scopeRef.current !== requestedScope) return
      if (runRef.current?.id && runRef.current.id !== runId) return
      try {
        const next = await p.client.getAgentRun(runId)
        if (!mounted.current || terminalRef.current) return
        if (runRef.current?.id && runRef.current.id !== runId) return
        if (isTerminal(next.status)) {
          finishFromRun(next)
          return
        }
        syncRun(next)
        if (next.status === 'waiting_approval') {
          terminalRef.current = true
          stopPolling()
        }
      } catch (e) {
        if (mounted.current) setError(errorMessage(e))
      }
    }
    pollTimerRef.current = setInterval(() => void tick(), 1500)
    void tick()
  }
  function streamClosed(runId: string) {
    if (terminalRef.current || !mounted.current || !visible.current) return
    if (runRef.current?.id && runRef.current.id !== runId) return
    failuresRef.current++
    if (failuresRef.current >= 2) {
      startPolling(runId)
      return
    }
    reconnectTimerRef.current = setTimeout(() => {
      reconnectTimerRef.current = null
      if (!visible.current || terminalRef.current) return
      if (runRef.current?.id && runRef.current.id !== runId) return
      subscribe(runId, lastSeqRef.current, true)
    }, 700)
  }
  function subscribe(runId: string, afterSeq: number, keepFailures = false) {
    closeStream()
    stopPolling()
    streamRunRef.current = runId
    lastSeqRef.current = Math.max(lastSeqRef.current, afterSeq)
    if (!keepFailures) failuresRef.current = 0
    terminalRef.current = false
    let disposed = false
    const handlers: AgentStreamHandlers = {
      onEvent: (event) => {
        if (streamRunRef.current === runId) handleEvent(event, runId)
      },
      onError: (streamError) => {
        if (streamRunRef.current !== runId || disposed) return
        if (keepFailures && failuresRef.current >= 2) setError(errorMessage(streamError))
      },
      onClose: () => {
        if (disposed || streamRunRef.current !== runId) return
        streamClosed(runId)
      },
    }
    void p.client
      .openAgentEventStream(runId, afterSeq, handlers)
      .then((close) => {
        if (disposed || !mounted.current || streamRunRef.current !== runId) {
          close()
          return
        }
        closeStreamRef.current = close
      })
      .catch((e) => {
        if (disposed || streamRunRef.current !== runId) return
        streamClosed(runId)
        if (failuresRef.current >= 2) setError(errorMessage(e))
      })
    disposed = false
  }
  function handleEvent(event: AgentEvent, runId: string) {
    if (typeof event.seq === 'number' && event.seq <= lastSeqRef.current) return
    if (event.seq > lastSeqRef.current) lastSeqRef.current = event.seq
    if (event.type === 'heartbeat') return
    if (event.type === 'step') {
      const value = stepText(event.data)
      if (value) setStatusText(value)
      const call = toolCallOf(event.data)
      if (call) applyToolCall(call)
      return
    }
    if (event.type === 'token') {
      queueToken(tokenText(event.data))
      return
    }
    if (event.type === 'card') {
      const card = cardOf(event.data)
      if (card) appendCard(card, runId)
      return
    }
    if (event.type === 'approval') {
      const approval = approvalOf(event.data)
      if (approval) {
        flushTokens()
        ensureApprovalMessage(approval, runId)
        setSending(false)
        terminalRef.current = true
        closeStream()
        stopPolling()
      }
      return
    }
    if (event.type === 'completed' || event.type === 'failed' || event.type === 'cancelled') {
      const next = runOf(event.data)
      if (next) {
        if (event.type !== 'completed' && next.status === 'running') next.status = event.type
        finishFromRun(next)
        return
      }
      flushTokens()
      const message = tokenText(event.data) || stepText(event.data)
      if (event.type === 'completed') {
        if (message) {
          if (streamingMsgRef.current)
            setMessages((old) =>
              old.map((item) =>
                item.id === streamingMsgRef.current ? { ...item, text: message } : item
              )
            )
          else
            setMessages((old) => [
              ...old,
              {
                id: localId('stream'),
                role: 'assistant',
                text: message,
                runId,
                createdAt: Date.now(),
              },
            ])
        }
        setRun((old) => (old ? { ...old, status: 'completed', text: message || old.text } : old))
        streamingMsgRef.current = ''
        setStreamingId('')
        setStatusText('')
        setSending(false)
        terminalRef.current = true
        closeStream()
        stopPolling()
        void p.reload()
        void refreshConversations()
        void refreshDetail()
        return
      }
      if (message) {
        appendCard(
          {
            type: 'error',
            title: event.type === 'cancelled' ? '已经停下' : '这次没做成',
            message,
            retryable: !!lastInputRef.current,
          },
          runId
        )
      }
      setRun((old) =>
        old ? { ...old, status: event.type === 'cancelled' ? 'cancelled' : 'failed' } : old
      )
      streamingMsgRef.current = ''
      setStreamingId('')
      setStatusText('')
      setSending(false)
      terminalRef.current = true
      closeStream()
      stopPolling()
      void refreshConversations()
      if (event.type !== 'cancelled') void refreshDetail()
      return
    }
    const next = runOf(event.data)
    if (next) syncRun(next)
  }
  async function restoreToolCalls(runId: string, seq: number) {
    const requestedScope = scopeRef.current
    let close: (() => void) | null = null
    try {
      close = await p.client.openAgentEventStream(runId, 0, {
        onEvent(event) {
          if (event.type !== 'step' || !alive(seq, requestedScope)) return
          const call = toolCallOf(event.data)
          if (call) applyToolCall(call)
        },
        onError() {},
        onClose() {},
      })
      setTimeout(() => close?.(), 2000)
    } catch {
      /* 旧运行事件可能已被清理 */
    }
  }
  async function openConversation(id: string, seq: number) {
    setToolCalls([])
    const requestedScope = scopeRef.current
    detailSeq.current++
    const detail = await p.client.getAgentConversation(id)
    if (!alive(seq, requestedScope)) return
    rememberConversation(id)
    setMessages(detail.messages)
    setRun(detail.run || null)
    setError('')
    setStatusText('')
    setStreamingId('')
    setPhotos({})
    streamingMsgRef.current = ''
    cardKeysRef.current = new Set(
      detail.messages.filter((message) => !!message.card).map((message) => cardKey(message.card!))
    )
    lastSeqRef.current = 0
    const active = detail.run && !isTerminal(detail.run.status)
    const waiting = detail.run?.status === 'waiting_approval'
    const lastRunId = [...detail.messages].reverse().find((message) => message.runId)?.runId
    terminalRef.current = !active || waiting
    setSending(!!active && !waiting)
    if (active && !waiting) {
      failuresRef.current = 0
      subscribe(detail.run!.id, 0)
    } else {
      if (lastRunId) void restoreToolCalls(lastRunId, seq)
      if (waiting)
        detail.run!.approvals?.forEach((approval) =>
          ensureApprovalMessage(approval, detail.run!.id)
        )
      closeStream()
      stopPolling()
    }
  }
  async function loadInitial() {
    const seq = ++loadSeq.current
    const requestedScope = scopeRef.current
    setLoading(true)
    try {
      const list = await p.client.listAgentConversations()
      if (!alive(seq, requestedScope)) return
      const sorted = sortConversations(list)
      setConversations(sorted)
      let saved = ''
      try {
        saved = String(Taro.getStorageSync(storageKey) || '')
      } catch {
        saved = ''
      }
      const target = sorted.some((item) => item.id === saved) ? saved : sorted[0]?.id || ''
      if (target) {
        await openConversation(target, seq)
        if (alive(seq, requestedScope)) setLoading(false)
      } else {
        rememberConversation('')
        setMessages([])
        setRun(null)
        setLoading(false)
      }
    } catch (e) {
      if (alive(seq, requestedScope)) {
        setError(errorMessage(e))
        setLoading(false)
      }
    }
  }
  async function applyStart(result: Awaited<ReturnType<typeof p.client.startAgentRun>>) {
    detailSeq.current++
    rememberConversation(result.conversation.id)
    upsertConversation(result.conversation)
    setError('')
    setStatusText('')
    streamingMsgRef.current = ''
    cardKeysRef.current = new Set()
    lastSeqRef.current = 0
    setRun(result.run)
    result.run.cards?.forEach((card) => appendCard(card, result.run.id))
    result.run.approvals?.forEach((approval) => ensureApprovalMessage(approval, result.run.id))
    if (result.run.text) seedStreaming(result.run.id, result.run.text)
    if (isTerminal(result.run.status)) {
      finishFromRun(result.run)
      return
    }
    if (result.run.status === 'waiting_approval') {
      terminalRef.current = true
      setSending(false)
      closeStream()
      stopPolling()
      return
    }
    setSending(true)
    terminalRef.current = false
    failuresRef.current = 0
    subscribe(result.run.id, 0)
  }
  async function send(value: string, context: TextContext = {}) {
    setToolCalls([])
    const trimmed = value.trim()
    if (!trimmed || sending || isActive(runRef.current?.status)) return false
    detailSeq.current++
    const localIdValue = localId('user')
    const last = lastInputRef.current
    const input =
      last?.clientRequestId &&
      last.text === trimmed &&
      last.context?.mealId === context.mealId &&
      last.context?.previousProposalId === context.previousProposalId
        ? last
        : { text: trimmed, context, clientRequestId: newId() }
    lastInputRef.current = input
    setCanRetry(true)
    setMessages((old) => [
      ...old,
      {
        id: localIdValue,
        role: 'user',
        text: trimmed,
        createdAt: Date.now(),
      },
    ])
    setSending(true)
    setError('')
    setStatusText('')
    try {
      const result = await p.client.startAgentRun({
        ...(conversationRef.current ? { conversationId: conversationRef.current } : {}),
        ...(newConversationRef.current ? { newConversation: true } : {}),
        ...input.context,
        text: trimmed,
        clientRequestId: input.clientRequestId!,
      })
      input.clientRequestId = undefined
      newConversationRef.current = false
      await applyStart(result)
      return true
    } catch (e) {
      setMessages((old) => old.filter((message) => message.id !== localIdValue))
      setError(errorMessage(e))
      setSending(false)
      if ((e as { code?: string }).code === 'CONFLICT') void p.reload()
      return false
    }
  }
  async function sendPhoto(photo: string, photoKind: 'stock' | 'recipe' = 'stock') {
    setToolCalls([])
    if (!photo || sending || isActive(runRef.current?.status)) return false
    detailSeq.current++
    const localIdValue = localId('user')
    lastInputRef.current = { photo, photoKind }
    setCanRetry(true)
    setMessages((old) => [
      ...old,
      {
        id: localIdValue,
        role: 'user',
        text: photoKind === 'recipe' ? '整理这张照片的菜谱' : '记下照片里的食材',
        createdAt: Date.now(),
      },
    ])
    setPhotos((old) => ({ ...old, [localIdValue]: photo }))
    setSending(true)
    setError('')
    setStatusText('')
    try {
      const result = await p.client.startAgentIntake({
        photo,
        photoKind,
        ...(conversationRef.current ? { conversationId: conversationRef.current } : {}),
        clientRequestId: newId(),
        ...(newConversationRef.current ? { newConversation: true } : {}),
      })
      newConversationRef.current = false
      await applyStart(result)
      return true
    } catch (e) {
      setMessages((old) => old.filter((message) => message.id !== localIdValue))
      setError(errorMessage(e))
      setSending(false)
      return false
    }
  }
  async function quick(action: string) {
    if (sending || isActive(runRef.current?.status)) return false
    setSending(true)
    setError('')
    try {
      const { card } = await p.client.quickAgent(action, conversationRef.current || undefined)
      setMessages((old) => [
        ...old,
        {
          id: localId('quick'),
          role: 'assistant',
          card,
          createdAt: Date.now(),
        },
      ])
      return true
    } catch (e) {
      setError(errorMessage(e))
      return false
    } finally {
      setSending(false)
    }
  }
  async function decide(runId: string, approvalId: string, decisions: Record<string, boolean>) {
    if (!runId || !approvalId || sending) return false
    detailSeq.current++
    setSending(true)
    setError('')
    try {
      const next = await p.client.decideAgentApproval(runId, approvalId, decisions)
      setRun(next)
      if (isTerminal(next.status)) {
        finishFromRun(next)
      } else if (next.status === 'waiting_approval') {
        setSending(false)
      } else {
        setSending(true)
        terminalRef.current = false
        subscribe(next.id, next.id === runId ? lastSeqRef.current : 0, true)
      }
      void refreshConversations()
      return true
    } catch (e) {
      setError(errorMessage(e))
      setSending(false)
      if ((e as { code?: string }).code === 'APPROVAL_EXPIRED') void refreshApproval(runId)
      return false
    }
  }
  async function refreshApproval(runId: string) {
    const requestedScope = scopeRef.current
    try {
      const next = await p.client.getAgentRun(runId)
      if (
        !mounted.current ||
        scopeRef.current !== requestedScope ||
        runRef.current?.id !== runId ||
        runRef.current.status !== 'waiting_approval'
      )
        return
      if (isTerminal(next.status)) finishFromRun(next)
    } catch {
      /* 回到首页时会再检查，也可以主动结束这次操作。 */
    }
  }
  async function cancel() {
    const id = runRef.current?.id || streamRunRef.current
    if (!id) return
    setSending(true)
    try {
      const next = await p.client.cancelAgentRun(id)
      finishFromRun(next)
    } catch (e) {
      setError(errorMessage(e))
      setSending(false)
    }
  }
  async function applyProposal(proposalId: string, dishIds: string[]) {
    if (!proposalId || !dishIds.length || sending || isActive(runRef.current?.status)) return
    setSending(true)
    setError('')
    try {
      const { result } = await p.client.applyAgentProposal(proposalId, dishIds)
      p.refresh()
      if (typeof result === 'string') {
        setApplied((old) => ({ ...old, [proposalId]: result }))
        p.setMealTarget(result)
      }
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setSending(false)
    }
  }
  async function retry() {
    const last = lastInputRef.current
    if (!last) return
    setError('')
    if (last.photo) await sendPhoto(last.photo, last.photoKind)
    else if (last.text && (await send(last.text, last.context))) return last.text
  }
  function newConversation() {
    loadSeq.current++
    detailSeq.current++
    closeStream()
    stopPolling()
    stopFlush()
    streamingMsgRef.current = ''
    cardKeysRef.current = new Set()
    lastSeqRef.current = 0
    failuresRef.current = 0
    terminalRef.current = false
    lastInputRef.current = null
    newConversationRef.current = true
    rememberConversation('')
    setMessages([])
    setRun(null)
    setLoading(false)
    setSending(false)
    setError('')
    setStatusText('')
    setToolCalls([])
    setStreamingId('')
    setPhotos({})
    setApplied({})
    setCanRetry(false)
  }
  function reloadConversation() {
    if (conversationRef.current) {
      const seq = ++loadSeq.current
      setLoading(true)
      void openConversation(conversationRef.current, seq)
        .catch((e) => {
          if (mounted.current) setError(errorMessage(e))
        })
        .finally(() => {
          if (mounted.current && loadSeq.current === seq) setLoading(false)
        })
      return
    }
    void loadInitial()
  }
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      closeStream()
      stopPolling()
      stopFlush()
    }
  }, [])
  useEffect(() => {
    if (!p.client) return
    resetLocal()
    void loadInitial()
    return () => {
      loadSeq.current++
      closeStream()
      stopPolling()
      stopFlush()
    }
  }, [scope, p.client])
  const approvalExpiry =
    run?.status === 'waiting_approval' ? run.approvals[0]?.expiresAt : undefined
  useEffect(() => {
    if (!run || !approvalExpiry) return
    const timer = setTimeout(
      () => void refreshApproval(run.id),
      Math.max(0, approvalExpiry - Date.now() + 500)
    )
    return () => clearTimeout(timer)
  }, [run?.id, approvalExpiry])
  useDidShow(() => {
    visible.current = true
    const current = runRef.current
    if (current?.status === 'waiting_approval') {
      void refreshApproval(current.id)
      return
    }
    if (current && !isTerminal(current.status) && !pollTimerRef.current && !streamRunRef.current) {
      if (failuresRef.current >= 2) startPolling(current.id)
      else subscribe(current.id, lastSeqRef.current, true)
    }
  })
  useDidHide(() => {
    visible.current = false
    closeStream()
    stopPolling()
  })
  return {
    conversations,
    conversationId,
    messages,
    run,
    loading,
    sending,
    error,
    statusText,
    toolCalls,
    streamingId,
    photos,
    applied,
    canRetry,
    send,
    sendPhoto,
    quick,
    approve: decide,
    reject: decide,
    cancel,
    applyProposal,
    retry,
    newConversation,
    reloadConversation,
  }
}
