import Taro from '@tarojs/taro'
import { copy, createSpace } from '../domain'
import type { Space, Outcome } from '../domain'
import type { Session } from './local'
import { localId } from './local'
import type { PlannerClient } from './client'
import type { RecognitionDraft } from './context'
import { setCloudPhotoUrls } from './photos'
interface Response {
  ok: boolean
  error?: { code: string; message: string }
  actorId?: string
  spaces?: Partial<Space>[]
  space?: Space
  result?: unknown
  draft?: RecognitionDraft
  urls?: Record<string, string>
  left?: boolean
}
export class CloudClient implements PlannerClient {
  readonly mode = 'cloud' as const
  private session!: Session
  constructor(environment: string) {
    Taro.cloud.init({ env: environment, traceUser: true })
  }
  private async call(
    action: string,
    data: Record<string, unknown> = {},
    command?: string,
    spaceId?: string
  ): Promise<Response> {
    const response = await Taro.cloud
      .callFunction({
        name: 'api',
        data: {
          action,
          command,
          data,
          spaceId:
            spaceId ||
            this.session?.activeSpaceId ||
            String(Taro.getStorageSync('meiwei-yuni.cloud.space') || ''),
        },
      })
      .catch(() => {
        throw new Error('云服务连接失败，请检查网络及环境配置后重试')
      })
    const result = response.result as Response
    if (!result?.ok) throw new Error(result?.error?.message || '云服务返回异常，请检查云函数部署')
    if (result.urls) setCloudPhotoUrls(result.urls)
    return result
  }
  async ready() {
    await this.read()
  }
  snapshot() {
    return copy(this.session)
  }
  private reading: Promise<Session> | null = null
  read(): Promise<Session> {
    if (this.reading) return this.reading
    this.reading = this.load().finally(() => {
      this.reading = null
    })
    return this.reading
  }
  private async load() {
    const requested = this.session?.activeSpaceId,
      r = await this.call('bootstrap')
    if (requested && this.session.activeSpaceId !== requested) return this.snapshot()
    const incoming = r.space!,
      cached = this.session?.spaces.find((s) => s.id === incoming.id),
      space = cached && cached.revision > incoming.revision ? cached : incoming
    this.session = {
      schema: 1,
      actorId: r.actorId!,
      activeSpaceId: space.id,
      spaces: r.spaces!.map((m) =>
        m.id === space.id ? space : { ...createSpace(m.id!, m.name!, m.ownerId!, '家人'), ...m }
      ),
    }
    Taro.setStorageSync('meiwei-yuni.cloud.space', space.id)
    return this.snapshot()
  }
  private replace(space: Space, activate = false) {
    const i = this.session.spaces.findIndex((s) => s.id === space.id)
    if (i >= 0) {
      if (this.session.spaces[i].revision <= space.revision) this.session.spaces[i] = space
    } else this.session.spaces.push(space)
    if (activate) this.session.activeSpaceId = space.id
    Taro.setStorageSync('meiwei-yuni.cloud.space', this.session.activeSpaceId)
  }
  private uploaded = new Map<string, string>()
  private async upload(photo: string) {
    if (['salad', 'bowl', 'soup', 'greens'].includes(photo) || photo.startsWith('cloud://'))
      return photo
    if (this.uploaded.has(photo)) return this.uploaded.get(photo)!
    const ext = /\.(png|webp)$/i.exec(photo)?.[1] || 'jpg',
      result = await Taro.cloud
        .uploadFile({
          cloudPath: `spaces/${this.session.activeSpaceId}/${this.session.actorId}/${localId()}.${ext}`,
          filePath: photo,
        })
        .catch(() => {
          throw new Error('图片上传失败，请检查网络及云存储配置')
        })
    this.uploaded.set(photo, result.fileID)
    return result.fileID
  }
  async run(command: string, data: Record<string, unknown> = {}): Promise<Outcome> {
    const payload = { ...data }
    if (typeof payload.photo === 'string' && payload.photo)
      payload.photo = await this.upload(payload.photo)
    const r = await this.call('execute', payload, command)
    if (r.left) await this.read()
    else this.replace(r.space!)
    return {
      space: this.session.spaces.find((s) => s.id === this.session.activeSpaceId)!,
      result: r.result,
    }
  }
  async create(name: string, nickname: string) {
    const r = await this.call('space.create', { name, nickname })
    this.replace(r.space!, true)
    return r.space!
  }
  async switchSpace(id: string) {
    const r = await this.call('space.get', {}, undefined, id)
    this.replace(r.space!, true)
  }
  switchActor() {
    throw new Error('云端模式由微信身份识别，无法切换为其他成员')
  }
  async join(spaceId: string, token: string, name: string) {
    const r = await this.call('execute', { token, name }, 'space.join', spaceId)
    this.replace(r.space!, true)
  }
  async recognize(kind: RecognitionDraft['kind'], photo: string, requestId: string) {
    const fileId = await this.upload(photo),
      r = await this.call('recognize', { kind, photo: fileId, requestId })
    return r.draft!
  }
}
