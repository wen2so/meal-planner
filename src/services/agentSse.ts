import Taro from '@tarojs/taro'
import type { AgentEvent, AgentStreamHandlers } from '../domain/agent'

/** 事件流的网络错误；statusCode 供上层识别登录失效等状态。 */
export class AgentSseError extends Error {
  constructor(
    message: string,
    public statusCode = 0
  ) {
    super(message)
    this.name = 'AgentSseError'
  }
}

interface ChunkTask {
  abort?: () => void
  onChunkReceived?: (callback: (result: { data: ArrayBuffer }) => void) => void
  offChunkReceived?: (callback: (result: { data: ArrayBuffer }) => void) => void
}

interface WeappRequestOptions {
  url: string
  method: 'GET'
  header: Record<string, string>
  responseType: 'arraybuffer'
  enableChunked: boolean
  timeout: number
  success: (result: { statusCode?: number; data?: ArrayBuffer }) => void
  fail: (result: { errMsg?: string }) => void
}

/** 微信基础库全局对象；非小程序环境（或类型缺失）时退回 Taro.request。 */
declare const wx: { request?: (options: WeappRequestOptions) => ChunkTask } | undefined

interface Utf8Decoder {
  push(chunk: ArrayBuffer): string
  flush(): string
}

/** 增量 UTF-8 解码：保留跨 chunk 的半个字符，非法字节输出 U+FFFD 后继续。 */
function createUtf8Decoder(): Utf8Decoder {
  let pending: number[] = []
  const decode = (bytes: number[], final: boolean): string => {
    let out = ''
    let i = 0
    while (i < bytes.length) {
      const first = bytes[i]
      if (first < 0x80) {
        out += String.fromCharCode(first)
        i++
        continue
      }
      let need = 0
      let code = 0
      let min = 0
      if ((first & 0xe0) === 0xc0) {
        need = 1
        code = first & 0x1f
        min = 0x80
      } else if ((first & 0xf0) === 0xe0) {
        need = 2
        code = first & 0x0f
        min = 0x800
      } else if ((first & 0xf8) === 0xf0) {
        need = 3
        code = first & 0x07
        min = 0x10000
      } else {
        out += '�'
        i++
        continue
      }
      if (i + need >= bytes.length) {
        // 字符还没收全：流未结束就留到下一个 chunk；流结束则替换后继续。
        if (final) {
          out += '�'
          i++
          continue
        }
        break
      }
      let valid = true
      for (let k = 1; k <= need; k++) {
        const next = bytes[i + k]
        if ((next & 0xc0) !== 0x80) {
          valid = false
          break
        }
        code = (code << 6) | (next & 0x3f)
      }
      if (!valid || code < min || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
        out += '�'
        i++
        continue
      }
      if (code >= 0x10000) {
        code -= 0x10000
        out += String.fromCharCode(0xd800 + (code >> 10), 0xdc00 + (code & 0x3ff))
      } else out += String.fromCharCode(code)
      i += need + 1
    }
    if (i < bytes.length && !final) pending = bytes.slice(i)
    return out
  }
  return {
    push(chunk) {
      const incoming = Array.from(new Uint8Array(chunk))
      const bytes = pending.length ? pending.concat(incoming) : incoming
      pending = []
      return decode(bytes, false)
    },
    flush() {
      if (!pending.length) return ''
      const bytes = pending
      pending = []
      return decode(bytes, true)
    },
  }
}

/**
 * 解析单个 SSE 帧。服务端把事件负载放在 data、序号和类型放在 id / event；
 * 若 data 本身是完整 AgentEvent JSON，也兼容。
 */
function parseFrame(frame: string): AgentEvent | null {
  let id = 0
  let name = ''
  const data: string[] = []
  for (const line of frame.split('\n')) {
    if (!line || line.startsWith(':')) continue
    const colon = line.indexOf(':')
    const field = colon < 0 ? line : line.slice(0, colon)
    let value = colon < 0 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'id') id = Number(value) || 0
    else if (field === 'event') name = value
    else if (field === 'data') data.push(value)
  }
  if (!data.length) return null
  const parsed = JSON.parse(data.join('\n')) as unknown
  const record =
    parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : undefined
  if (record && typeof record.seq === 'number' && typeof record.type === 'string') {
    return {
      seq: Number(record.seq) || 0,
      type: record.type as AgentEvent['type'],
      data: record.data,
    }
  }
  if (!name) return null
  return { seq: id, type: name as AgentEvent['type'], data: parsed }
}

export function openAgentSse(options: {
  url: string
  token: string
  /** 调用方通常已在 url 中带上 after；保留字段便于记录断点位置。 */
  lastEventId?: number
  handlers: AgentStreamHandlers
}): () => void {
  const { url, token, handlers } = options
  const decoder = createUtf8Decoder()
  let buffer = ''
  let finished = false
  let closed = false
  let receivedChunks = false

  const report = (error: Error) => {
    try {
      handlers.onError?.(error)
    } catch {
      // 忽略错误回调自身抛出的异常
    }
  }

  const emit = (event: AgentEvent) => {
    try {
      handlers.onEvent(event)
    } catch {
      // 业务侧处理异常不中断事件流
    }
  }

  const dispatch = (frame: string) => {
    if (!frame.trim()) return
    let event: AgentEvent | null = null
    try {
      event = parseFrame(frame)
    } catch {
      report(new AgentSseError('事件流解析失败，请稍后重试'))
      return
    }
    if (event) emit(event)
  }

  const consume = (text: string) => {
    if (!text) return
    buffer = (buffer + text).replace(/\r\n/g, '\n')
    const frames = buffer.split('\n\n')
    buffer = frames.pop() || ''
    frames.forEach(dispatch)
  }

  const finish = (error?: Error) => {
    if (finished || closed) return
    finished = true
    if (error) report(error)
    try {
      handlers.onClose?.()
    } catch {
      // 忽略关闭回调自身抛出的异常
    }
  }

  const complete = () => {
    if (finished || closed) return
    consume(decoder.flush())
    if (buffer.trim()) dispatch(buffer)
    buffer = ''
    finish()
  }

  const onChunk = (result: { data: ArrayBuffer }) => {
    if (finished || closed || !result || !result.data) return
    receivedChunks = true
    try {
      consume(decoder.push(result.data))
    } catch {
      finish(new AgentSseError('事件流解析失败，请稍后重试'))
    }
  }

  const request = {
    url,
    method: 'GET' as const,
    header: { Authorization: 'Bearer ' + token },
    responseType: 'arraybuffer' as const,
    enableChunked: true,
    timeout: 300000,
    success: (result: { statusCode?: number; data?: ArrayBuffer }) => {
      const status = Number(result.statusCode || 0)
      if (status && (status < 200 || status >= 300)) {
        finish(new AgentSseError('连接助手失败，请稍后重试', status))
        return
      }
      // 部分环境不按 chunk 回调，完整响应体在结束时一次性给出。
      if (!receivedChunks && result.data instanceof ArrayBuffer) {
        try {
          consume(decoder.push(result.data))
        } catch {
          finish(new AgentSseError('事件流解析失败，请稍后重试'))
          return
        }
      }
      complete()
    },
    fail: () => finish(new AgentSseError('网络连接中断，请稍后重试')),
  }
  const weapp = typeof wx !== 'undefined' ? wx : undefined
  let created: ChunkTask
  try {
    if (weapp?.request) created = weapp.request(request)
    else {
      const fallback = Taro.request(request) as unknown as ChunkTask
      Promise.resolve(fallback).catch(() => {})
      created = fallback
    }
  } catch {
    finish(new AgentSseError('网络连接失败，请稍后重试'))
    return () => {}
  }
  if (typeof created.onChunkReceived !== 'function') {
    finish(new AgentSseError('当前微信版本不支持流式接收，请更新微信后重试'))
    created.abort?.()
    return () => {}
  }
  created.onChunkReceived(onChunk)
  return () => {
    if (closed) return
    closed = true
    if (typeof created.offChunkReceived === 'function') created.offChunkReceived(onChunk)
    if (!finished) created.abort?.()
  }
}
