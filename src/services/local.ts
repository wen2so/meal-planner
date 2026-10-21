import { createSpace, execute, copy, day } from '../domain/index.ts'
import type { Space, Env, Outcome } from '../domain/index.ts'
import { sampleDishes } from '../domain/fixtures.ts'

export interface StoragePort {
  get(key: string): unknown
  set(key: string, value: unknown): void
}
export interface Session {
  schema: 1
  actorId: string
  activeSpaceId: string
  spaces: Space[]
}
export const STORAGE_KEY = 'meiwei-yuni.session.v1'
const LEGACY_KEY = 'shike.session.v1'
export function localId(): string {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12)
}
export function seedSession(): Session {
  const s = createSpace('local-home', '我们的小家', 'local-me', '我')
  s.members[0].preferences = ['少油少盐', '不吃香菜']
  s.members.push(
    { id: 'local-yuan', name: '阿远', role: 'member', preferences: [], allergies: [] },
    { id: 'local-mom', name: '妈妈', role: 'admin', preferences: ['清淡饮食'], allergies: [] }
  )
  s.dishes = sampleDishes()
  s.wishes = {
    'local-me': ['fish', 'bowl', 'soup'],
    'local-yuan': ['fish'],
    'local-mom': ['bowl', 'soup'],
  }
  const now = Date.now()
  s.batches = [
    ['pumpkin', '南瓜', 600, 'g', '冷藏', 2],
    ['spinach', '菠菜', 450, 'g', '冷藏', 1],
    ['salmon', '三文鱼', 250, 'g', '冷冻', 12],
    ['eggs', '鸡蛋', 8, '个', '冷藏', 9],
    ['milk', '牛奶', 500, 'ml', '冷藏', 5],
    ['carrot', '胡萝卜', 500, 'g', '冷藏', 6],
    ['avocado', '牛油果', 2, '个', '常温', 4],
    ['rice', '大米', 1000, 'g', '常温', 90],
  ].map(([id, name, qty, unit, place, days]) => ({
    id: String(id),
    name: String(name),
    qty: Number(qty),
    unit: String(unit),
    place: String(place),
    expiresOn: day(now + Number(days) * 86400000),
    createdAt: now,
  }))
  return { schema: 1, actorId: 'local-me', activeSpaceId: s.id, spaces: [s] }
}
export class LocalClient {
  readonly mode = 'local' as const
  private session: Session
  private storage: StoragePort
  private environment: () => Env
  constructor(
    storage: StoragePort,
    environment: () => Env = () => ({ now: Date.now(), id: localId, random: Math.random })
  ) {
    this.storage = storage
    this.environment = environment
    const current = storage.get(STORAGE_KEY),
      saved = current || storage.get(LEGACY_KEY)
    if (saved) {
      const s = saved as Session
      if (
        s.schema !== 1 ||
        !s.actorId ||
        !Array.isArray(s.spaces) ||
        !s.spaces.every(
          (x) => Array.isArray(x.members) && Array.isArray(x.dishes) && Array.isArray(x.batches)
        )
      )
        throw new Error('本地数据格式不受支持，请先备份，勿直接清空')
      this.session = copy(s)
      if (!current) {
        storage.set(STORAGE_KEY, this.session)
        const city = storage.get('shike.city')
        if (city && !storage.get('meiwei-yuni.city')) storage.set('meiwei-yuni.city', city)
      }
    } else {
      this.session = seedSession()
      storage.set(STORAGE_KEY, this.session)
    }
  }
  snapshot(): Session {
    const saved = this.storage.get(STORAGE_KEY) as Session
    if (saved?.schema === 1) this.session = copy(saved)
    return copy(this.session)
  }
  async ready() {}
  async read() {
    return this.snapshot()
  }
  async recognize(): Promise<never> {
    throw new Error('本地体验未接入视觉模型，请使用示例或人工录入')
  }
  private save(s: Session) {
    this.storage.set(STORAGE_KEY, s)
    this.session = copy(s)
  }
  run(action: string, data: Record<string, unknown> = {}): Outcome {
    const session = this.snapshot(),
      index = session.spaces.findIndex((s) => s.id === session.activeSpaceId)
    if (index < 0) throw new Error('请先创建或加入一个共享空间')
    const out = execute(session.spaces[index], session.actorId, action, data, this.environment())
    session.spaces[index] = out.space
    this.save(session)
    return out
  }
  create(name: string, nickname: string): Space {
    const session = this.snapshot()
    if (session.spaces.length >= 20) throw new Error('最多加入 20 个共享空间')
    const space = createSpace(this.environment().id(), name, session.actorId, nickname)
    session.spaces.push(space)
    session.activeSpaceId = space.id
    this.save(session)
    return space
  }
  switchSpace(id: string) {
    const session = this.snapshot()
    if (!session.spaces.some((s) => s.id === id && s.members.some((m) => m.id === session.actorId)))
      throw new Error('你不是这个空间的成员')
    session.activeSpaceId = id
    this.save(session)
  }
  switchActor(id: string) {
    const session = this.snapshot(),
      space = session.spaces.find((s) => s.id === session.activeSpaceId)
    if (!space?.members.some((m) => m.id === id)) throw new Error('找不到这位成员')
    session.actorId = id
    this.save(session)
  }
  join(spaceId: string, token: string, name: string) {
    const session = this.snapshot(),
      index = session.spaces.findIndex((s) => s.id === spaceId)
    if (index < 0) throw new Error('本地模式只能加入当前设备已有的空间')
    const out = execute(
      session.spaces[index],
      session.actorId,
      'space.join',
      { token, name },
      this.environment()
    )
    session.spaces[index] = out.space
    session.activeSpaceId = spaceId
    this.save(session)
  }
}
