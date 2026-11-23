import Taro from '@tarojs/taro'
import { copy, createSpace } from '../domain'
import type { Space, Outcome } from '../domain'
import type { Session } from './session'
import { newId } from './ids'
import type { PlannerClient } from './client'
import { setRemotePhotoUrls } from './photos'
import { stableJson } from '../domain/commands'
import type { ReviewInput, MealReview } from '../domain/meal-review'
import type { AssistantInput, AssistantTask } from '../domain/assistant'
import type {
  AgentCard,
  AgentConversation,
  AgentConversationDetail,
  AgentMessage,
  AgentRun,
  AgentRunInput,
  AgentStartResult,
  AgentStreamHandlers,
} from '../domain/agent'
import { AgentSseError, openAgentSse } from './agentSse'

export class ApiError extends Error {
  constructor(
    message: string,
    public code: string,
    public status = 0
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

interface Response<T> {
  ok: boolean
  error?: { code: string; message: string }
  actorId?: string
  spaces?: Partial<Space>[]
  space?: Space
  result?: unknown
  urls?: Record<string, string>
  token?: string
  fileId?: string
  url?: string
  left?: boolean
  invite?: { spaceName: string; expiresAt: number }
  review?: MealReview
  task?: AssistantTask
  conversations?: AgentConversation[]
  conversation?: AgentConversation
  messages?: AgentMessage[]
  run?: AgentRun
  card?: AgentCard
  protocolVersion?: number
  revision?: number
  inventoryRevision?: number
}
const TOKEN_KEY = 'meiwei-yuni.remote.token'
const ACTIVE_SPACE_KEY = 'meiwei-yuni.remote.space'

function readBase64(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    Taro.getFileSystemManager().readFile({
      filePath,
      encoding: 'base64',
      success: (result) => resolve(String(result.data)),
      fail: (error) => reject(new Error(error.errMsg || '读取图片失败')),
    })
  })
}

/**
 * 自建服务客户端：登录换取令牌，所有共享空间读写都经过 HTTPS API。
 * 客户端不能直接访问服务器数据目录，也不信任本地声明的成员身份。
 */
export class RemoteClient implements PlannerClient {
  private apiBase: string
  private token = ''
  private session!: Session
  private reading: Promise<Session> | null = null
  private protocolVersion = 1
  private uploaded = new Map<string, string>()
  constructor(apiBase: string) {
    const base = String(apiBase || '').replace(/\/$/, '')
    if (!/^https?:\/\/[^\s]+$/i.test(base)) throw new Error('服务暂时不可用，请稍后重试')
    this.apiBase = base
  }
  private async send(
    path: string,
    payload: Record<string, unknown>,
    withAuth: boolean
  ): Promise<{ statusCode: number; data: Response<unknown> }> {
    if (withAuth) await this.ensureToken()
    const header: Record<string, string> = { 'Content-Type': 'application/json' }
    if (withAuth) header.Authorization = 'Bearer ' + this.token
    const response = await Taro.request({
      url: this.apiBase + path,
      method: 'POST',
      data: { ...payload, protocolVersion: 2 },
      header,
      timeout: 25000,
    }).catch(() => {
      throw new ApiError('网络连接失败，结果尚未确认，请重试', 'NETWORK')
    })
    return { statusCode: response.statusCode, data: response.data as Response<unknown> }
  }
  private async ensureToken() {
    if (this.token) return
    const saved = Taro.getStorageSync(TOKEN_KEY)
    if (typeof saved === 'string' && saved) {
      this.token = saved
      return
    }
    const login = await Taro.login().catch(() => {
      throw new Error('微信登录失败，请重新打开小程序')
    })
    const response = await this.send('/api/login', { code: login.code }, false),
      result = response.data
    if (response.statusCode < 200 || response.statusCode >= 300 || !result?.token)
      throw new Error(result?.error?.message || '微信登录失败，请稍后重试')
    this.token = result.token
    Taro.setStorageSync(TOKEN_KEY, this.token)
  }
  private async call<T extends Response<unknown>>(
    path: string,
    payload: Record<string, unknown> = {}
  ): Promise<T> {
    let response = await this.send(path, payload, true)
    if (response.statusCode === 401) {
      this.token = ''
      Taro.removeStorageSync(TOKEN_KEY)
      response = await this.send(path, payload, true)
    }
    const result = response.data as T
    if (response.statusCode < 200 || response.statusCode >= 300 || !result?.ok) {
      if (path.startsWith('/api/assistant/') && result?.error?.code === 'UNKNOWN_ACTION')
        throw new ApiError(
          'AI 服务尚未就绪，输入已保留，可先手动录入',
          'SERVICE_UPDATE_REQUIRED',
          response.statusCode
        )
      throw new ApiError(
        result?.error?.message || '服务返回异常，请稍后重试',
        result?.error?.code || 'SERVER_ERROR',
        response.statusCode
      )
    }
    if (result.urls) setRemotePhotoUrls(result.urls)
    if (result.fileId && result.url) setRemotePhotoUrls({ [result.fileId]: result.url })
    return result
  }
  async ready() {
    await this.read()
  }
  snapshot() {
    if (!this.session) throw new Error('数据加载中，请稍候')
    return copy(this.session)
  }
  read(): Promise<Session> {
    if (this.reading) return this.reading
    this.reading = this.load().finally(() => {
      this.reading = null
    })
    return this.reading
  }
  private async load() {
    const requested = this.session?.activeSpaceId,
      r = await this.call<Response<Session>>('/api/bootstrap', {
        spaceId: requested || String(Taro.getStorageSync(ACTIVE_SPACE_KEY) || ''),
      })
    // 切换空间时若旧请求晚到，不覆盖用户已经选择的空间。
    if (requested && this.session.activeSpaceId !== requested) return this.snapshot()
    if (!r.space || !r.actorId || !r.spaces?.length) throw new Error('数据加载失败，请稍后重试')
    this.protocolVersion = Number(r.protocolVersion || 1)
    const incoming = r.space,
      cached = this.session?.spaces.find((s) => s.id === incoming.id),
      space = cached && cached.revision > incoming.revision ? cached : incoming
    this.session = {
      schema: 1,
      actorId: r.actorId,
      activeSpaceId: space.id,
      spaces: r.spaces.map((summary) =>
        summary.id === space.id
          ? space
          : { ...createSpace(summary.id!, summary.name!, summary.ownerId!, '家人'), ...summary }
      ),
    }
    Taro.setStorageSync(ACTIVE_SPACE_KEY, space.id)
    return this.snapshot()
  }
  private replace(space: Space, activate = false) {
    const index = this.session.spaces.findIndex((s) => s.id === space.id)
    if (index >= 0) {
      if (this.session.spaces[index].revision <= space.revision) this.session.spaces[index] = space
    } else this.session.spaces.push(space)
    if (activate) this.session.activeSpaceId = space.id
    Taro.setStorageSync(ACTIVE_SPACE_KEY, this.session.activeSpaceId)
  }
  private async upload(photo: string) {
    const spaceId = this.session.activeSpaceId
    if (['salad', 'bowl', 'soup', 'greens'].includes(photo) || photo.startsWith('spaces/'))
      return photo
    const cacheKey = spaceId + ':' + photo
    if (this.uploaded.has(cacheKey)) return this.uploaded.get(cacheKey)!
    const ext = /\.(png|webp|jpe?g)(?:$|\?)/i.exec(photo)?.[1]?.toLowerCase() || 'jpg',
      data = await readBase64(photo),
      result = await this.call<Response<unknown>>('/api/upload', {
        spaceId,
        data,
        ext,
      })
    if (!result.fileId) throw new Error('图片上传失败')
    this.uploaded.set(cacheKey, result.fileId)
    return result.fileId
  }
  async run(command: string, data: Record<string, unknown> = {}): Promise<Outcome> {
    if (this.protocolVersion !== 2)
      throw new Error('餐桌服务尚未更新，输入已保留，请更新服务后继续')
    const payload = { ...data }
    const spaceId = this.session.activeSpaceId
    const operationKey = `meiwei-yuni.pending:${this.session.actorId}:${this.session.activeSpaceId}`
    const pending: Record<string, string> = Taro.getStorageSync(operationKey) || {}
    const fingerprint = stableJson({ command, data })
    const once =
      [
        'dish.create',
        'meal.create',
        'meal.open',
        'meal.applyPlan',
        'meal.repeat',
        'dish.collect',
        'dish.delete',
        'pantry.set',
        'diet.save',
        'diet.delete',
        'tag.save',
        'tag.delete',
        'meal.delete',
        'meal.deleteHistory',
      ].includes(command) && !payload.requestId
    if (once) {
      payload.requestId = pending[fingerprint] || newId()
      pending[fingerprint] = String(payload.requestId)
      Taro.setStorageSync(operationKey, pending)
    }
    const preparedKey = operationKey + ':prepared'
    const prepared: Record<string, { hash: string; payload: Record<string, unknown>; at: number }> =
      Taro.getStorageSync(preparedKey) || {}
    // 只保留一天内、最近 40 个待重试正文；防止 storage 长期累积。
    const cutoff = Date.now() - 86400000
    let pruned = false
    for (const [key, record] of Object.entries(prepared)) {
      if (!record || !Number.isFinite(record.at) || record.at < cutoff) {
        delete prepared[key]
        pruned = true
      }
    }
    const preparedKeys = Object.keys(prepared)
    if (preparedKeys.length > 40) {
      preparedKeys.slice(0, preparedKeys.length - 40).forEach((key) => delete prepared[key])
      pruned = true
    }
    const pendingKeys = Object.keys(pending)
    if (pendingKeys.length > 40) {
      pendingKeys.slice(0, pendingKeys.length - 40).forEach((key) => delete pending[key])
      Taro.setStorageSync(operationKey, pending)
    }
    if (pruned) Taro.setStorageSync(preparedKey, prepared)
    const retryKey = payload.requestId
      ? command + ':' + payload.requestId
      : command === 'meal.complete'
        ? command + ':' + payload.mealId
        : ''
    const inputHash = stableJson({ ...data, revision: undefined, inventoryRevision: undefined })
    if (retryKey && prepared[retryKey]) {
      if (prepared[retryKey].hash !== inputHash)
        throw new Error('上次提交结果还未确认，请先重试原操作')
      Object.assign(payload, prepared[retryKey].payload)
    }
    if (typeof payload.photo === 'string' && payload.photo)
      payload.photo = await this.upload(payload.photo)
    if (retryKey) {
      prepared[retryKey] = { hash: inputHash, payload, at: Date.now() }
      Taro.setStorageSync(preparedKey, prepared)
    }
    let result: Response<Outcome>
    try {
      result = await this.call<Response<Outcome>>('/api/execute', {
        spaceId,
        command,
        data: payload,
      })
    } catch (e) {
      if (
        retryKey &&
        e instanceof ApiError &&
        !['NETWORK', 'PROCESSING', 'SERVER_ERROR'].includes(e.code)
      ) {
        delete prepared[retryKey]
        Taro.setStorageSync(preparedKey, prepared)
      }
      throw e
    }
    if (retryKey) {
      delete prepared[retryKey]
      Taro.setStorageSync(preparedKey, prepared)
    }
    if (once) {
      delete pending[fingerprint]
      Taro.setStorageSync(operationKey, pending)
    }
    if (result.left) await this.read()
    else this.replace(result.space!)
    return {
      space: this.session.spaces.find((s) => s.id === this.session.activeSpaceId)!,
      result: result.result,
    }
  }
  async create(name: string, nickname: string) {
    const result = await this.call<Response<unknown>>('/api/space/create', { name, nickname })
    this.replace(result.space!, true)
    return result.space!
  }
  async switchSpace(id: string) {
    const result = await this.call<Response<unknown>>('/api/space/get', { spaceId: id })
    this.replace(result.space!, true)
  }
  /** 轻量版本检查：没有变化时跳过整份空间同步。 */
  async revision(spaceId: string) {
    const result = await this.call<Response<unknown>>('/api/space/revision', { spaceId })
    if (typeof result.revision !== 'number') throw new Error('版本检查失败')
    return {
      revision: Number(result.revision),
      inventoryRevision: Number(result.inventoryRevision || 0),
    }
  }
  async join(spaceId: string, token: string, name: string) {
    const result = await this.call<Response<unknown>>('/api/execute', {
      spaceId,
      command: 'space.join',
      data: { token, name },
    })
    if (!result.space) throw new Error('加入餐桌失败')
    this.replace(result.space, true)
  }
  async inviteInfo(spaceId: string, token: string) {
    const result = await this.call<Response<unknown>>('/api/space/inviteInfo', {
      spaceId,
      data: { token },
    })
    if (!result.invite) throw new Error('邀请无效、已过期或已使用')
    return result.invite
  }
  async reviewMeal(input: ReviewInput, start = false): Promise<MealReview> {
    const result = await this.call<Response<unknown>>(
      start ? '/api/meal/review' : '/api/meal/review/get',
      {
        spaceId: this.session.activeSpaceId,
        data: input,
      }
    )
    if (!result.review) throw new Error('点评暂不可用，请稍后重试')
    return result.review
  }
  async startAssistantTask(input: AssistantInput): Promise<AssistantTask> {
    if (this.protocolVersion !== 2)
      throw new ApiError('AI 服务尚未更新，输入已保留，可先手动录入', 'SERVICE_UPDATE_REQUIRED')
    const spaceId = this.session.activeSpaceId
    const data = { ...input }
    if (data.photo) data.photo = await this.upload(data.photo)
    if (this.session.activeSpaceId !== spaceId) throw new Error('餐桌已切换，请重新操作')
    const result = await this.call<Response<unknown>>('/api/assistant/start', { spaceId, data })
    if (!result.task) throw new Error('助手暂不可用')
    return result.task
  }
  async getAssistantTask(id: string): Promise<AssistantTask> {
    const result = await this.call<Response<unknown>>('/api/assistant/get', {
      spaceId: this.session.activeSpaceId,
      data: { taskId: id },
    })
    if (!result.task) throw new Error('找不到这次建议')
    return result.task
  }
  private agentSpace() {
    if (this.protocolVersion !== 2)
      throw new ApiError('服务尚未更新，输入已保留，请稍后重试', 'SERVICE_UPDATE_REQUIRED')
    return this.session.activeSpaceId
  }
  private ensureAgentSpace(spaceId: string) {
    if (this.session.activeSpaceId !== spaceId) throw new Error('餐桌已切换，请重新操作')
  }
  async listAgentConversations(): Promise<AgentConversation[]> {
    const spaceId = this.agentSpace()
    const result = await this.call<Response<unknown>>('/api/agent/conversations/list', {
      spaceId,
      data: {},
    })
    this.ensureAgentSpace(spaceId)
    return result.conversations || []
  }
  async getAgentConversation(id: string): Promise<AgentConversationDetail> {
    const spaceId = this.agentSpace()
    const result = await this.call<Response<unknown>>('/api/agent/conversations/get', {
      spaceId,
      data: { conversationId: id },
    })
    this.ensureAgentSpace(spaceId)
    if (!result.conversation || !result.messages) throw new Error('找不到这次对话')
    return { conversation: result.conversation, messages: result.messages, run: result.run }
  }
  async startAgentRun(input: AgentRunInput): Promise<AgentStartResult> {
    const spaceId = this.agentSpace()
    const data = { ...input }
    if (data.photo) data.photo = await this.upload(data.photo)
    this.ensureAgentSpace(spaceId)
    const result = await this.call<Response<unknown>>('/api/agent/runs/start', { spaceId, data })
    this.ensureAgentSpace(spaceId)
    if (!result.run || !result.conversation) throw new Error('助手暂时不可用，请稍后重试')
    return { run: result.run, conversation: result.conversation }
  }
  async getAgentRun(id: string): Promise<AgentRun> {
    const spaceId = this.agentSpace()
    const result = await this.call<Response<unknown>>('/api/agent/runs/get', {
      spaceId,
      data: { runId: id },
    })
    this.ensureAgentSpace(spaceId)
    if (!result.run) throw new Error('找不到这次操作')
    return result.run
  }
  async quickAgent(action: string, conversationId?: string): Promise<{ card: AgentCard }> {
    const spaceId = this.agentSpace()
    const result = await this.call<Response<unknown>>('/api/agent/quick', {
      spaceId,
      data: { action, ...(conversationId ? { conversationId } : {}) },
    })
    this.ensureAgentSpace(spaceId)
    if (!result.card) throw new Error('暂时没有可展示的内容')
    return { card: result.card }
  }
  async decideAgentApproval(
    runId: string,
    approvalId: string,
    decisions: Record<string, boolean>
  ): Promise<AgentRun> {
    const spaceId = this.agentSpace()
    const result = await this.call<Response<unknown>>('/api/agent/runs/approve', {
      spaceId,
      data: { runId, approvalId, decisions },
    })
    this.ensureAgentSpace(spaceId)
    if (!result.run) throw new Error('找不到这次操作')
    return result.run
  }
  async cancelAgentRun(id: string): Promise<AgentRun> {
    const spaceId = this.agentSpace()
    const result = await this.call<Response<unknown>>('/api/agent/runs/cancel', {
      spaceId,
      data: { runId: id },
    })
    this.ensureAgentSpace(spaceId)
    if (!result.run) throw new Error('找不到这次操作')
    return result.run
  }
  async applyAgentProposal(proposalId: string, dishIds: string[]): Promise<Outcome> {
    const spaceId = this.agentSpace()
    const result = await this.call<Response<unknown>>('/api/agent/proposals/apply', {
      spaceId,
      data: { proposalId, dishIds },
    })
    this.ensureAgentSpace(spaceId)
    if (!result.space) throw new Error('方案应用失败，请稍后重试')
    this.replace(result.space)
    return {
      space: this.session.spaces.find((s) => s.id === this.session.activeSpaceId)!,
      result: result.result,
    }
  }
  async startAgentIntake(input: {
    conversationId?: string
    photo: string
    photoKind?: 'stock' | 'recipe'
    text?: string
    clientRequestId: string
    newConversation?: boolean
  }): Promise<AgentStartResult> {
    const spaceId = this.agentSpace()
    const photo = await this.upload(input.photo)
    this.ensureAgentSpace(spaceId)
    const result = await this.call<Response<unknown>>('/api/agent/intake', {
      spaceId,
      data: {
        photo,
        photoKind: input.photoKind,
        conversationId: input.conversationId,
        text: input.text,
        clientRequestId: input.clientRequestId,
        ...(input.newConversation ? { newConversation: true } : {}),
      },
    })
    this.ensureAgentSpace(spaceId)
    if (!result.run || !result.conversation) throw new Error('助手暂时不可用，请稍后重试')
    return { run: result.run, conversation: result.conversation }
  }
  async openAgentEventStream(
    runId: string,
    afterSeq: number,
    handlers: AgentStreamHandlers
  ): Promise<() => void> {
    if (this.protocolVersion !== 2)
      throw new ApiError('服务尚未更新，输入已保留，请稍后重试', 'SERVICE_UPDATE_REQUIRED')
    await this.ensureToken()
    const spaceId = this.session.activeSpaceId
    const url =
      this.apiBase +
      '/api/agent/events?runId=' +
      encodeURIComponent(runId) +
      '&spaceId=' +
      encodeURIComponent(spaceId) +
      '&after=' +
      encodeURIComponent(String(afterSeq || 0))
    let closed = false
    let retried = false
    let retryPending = false
    let abort: (() => void) | null = null
    const open = () => {
      abort = openAgentSse({
        url,
        token: this.token,
        lastEventId: afterSeq,
        handlers: {
          onEvent: handlers.onEvent,
          onClose: () => {
            if (retryPending) {
              retryPending = false
              return
            }
            if (!closed) handlers.onClose?.()
          },
          onError: (error) => {
            const status = error instanceof AgentSseError ? error.statusCode : 0
            if (status !== 401 || retried || closed) {
              handlers.onError?.(error)
              return
            }
            // 令牌失效：清除后重新登录并重开一次事件流。
            retried = true
            retryPending = true
            this.token = ''
            Taro.removeStorageSync(TOKEN_KEY)
            this.ensureToken()
              .then(() => {
                if (!closed) open()
              })
              .catch((e) => {
                retryPending = false
                if (closed) return
                handlers.onError?.(e instanceof Error ? e : new Error('登录状态已失效'))
                handlers.onClose?.()
              })
          },
        },
      })
    }
    open()
    return () => {
      closed = true
      abort?.()
    }
  }
}
