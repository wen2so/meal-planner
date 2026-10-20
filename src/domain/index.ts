/** Shared, deterministic business rules used by local persistence and CloudBase transactions. */
export type Role = 'owner' | 'admin' | 'member'
export interface Member { id: string; name: string; role: Role; preferences: string[]; allergies: string[] }
export interface Ingredient { name: string; qty: number; unit: string }
export interface Dish { id: string; name: string; category: string; photo: string; minutes: number; servings: number; ingredients: Ingredient[]; steps: string[]; tags: string[]; allergens: string[]; verified: boolean; creatorId: string; revision: number; archived?: boolean }
export interface Batch { id: string; name: string; qty: number; unit: string; place: string; expiresOn: string; createdAt: number }
export interface Movement { id: string; batchId: string; name: string; delta: number; unit: string; reason: string; actorId: string; at: number }
export interface Meal { id: string; name: string; date: string; diners: string[]; creatorId: string; servings: number; status: 'collecting'|'cooking'|'completed'|'cancelled'; selections: Record<string,string[]>; dishes: Dish[]; completedAt?: number; feedback?: string; consumed?: Ingredient[]; revision: number }
export interface Draw { id: string; mealId?: string; candidateIds: string[]; weights: number[]; dishId: string; actorId: string; at: number }
export interface Space { id: string; name: string; ownerId: string; members: Member[]; dishes: Dish[]; wishes: Record<string,string[]>; meals: Meal[]; batches: Batch[]; movements: Movement[]; draws: Draw[]; invites: { token: string; expiresAt: number; remaining: number }[]; receipts: Record<string,unknown>; revision: number }
export interface Env { now: number; id: () => string; random: () => number }
export interface Outcome { space: Space; result: unknown }
export class DomainError extends Error { code: string; constructor(code: string, message: string) { super(message); this.code = code; this.name = 'DomainError' } }
export const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
export const requireThat: (condition: unknown, message: string, code?: string) => asserts condition = (condition, message, code = 'INVALID') => { if (!condition) throw new DomainError(code, message) }
export function text(v: unknown, label: string, max = 60): string { requireThat(typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max, `${label}需要填写，且不能超过 ${max} 字`); return v.trim() }
export function amount(v: unknown, label: string, allowZero = false): number { const n = Number(v); requireThat(v !== '' && v !== null && v !== undefined && Number.isFinite(n) && (allowZero ? n >= 0 : n > 0) && n <= 100000, `${label}必须是${allowZero?'非负':'正'}数，且不超过 100000`); return Math.round(n * 1000) / 1000 }
export const strings = (v: unknown): string[] => { requireThat(Array.isArray(v) && v.length <= 100 && v.every(x => typeof x === 'string' && x.length <= 100), '列表格式不正确'); return [...new Set(v as string[])].map(s => s.trim()).filter(Boolean) }
export function day(now: number): string { return new Date(now + 8 * 3600000).toISOString().slice(0, 10) }
export function memberOf(s: Space, actorId: string): Member { const m = s.members.find(x => x.id === actorId); requireThat(m, '你尚未加入这个共享空间', 'FORBIDDEN'); return m }
function manager(s: Space, actorId: string) { requireThat(memberOf(s, actorId).role !== 'member', '需要创建者或管理员权限', 'FORBIDDEN') }
export function createSpace(id: string, name: string, actorId: string, nickname: string): Space { return { id, name: text(name, '空间名称', 24), ownerId: actorId, members: [{ id: actorId, name: text(nickname, '昵称', 16), role: 'owner', preferences: [], allergies: [] }], dishes: [], wishes: {}, meals: [], batches: [], movements: [], draws: [], invites: [], receipts: {}, revision: 1 } }

export function execute(original: Space, actorId: string, action: string, data: Record<string, unknown>, env: Env): Outcome {
  const s = copy(original)
  // Joining is the only command available before membership; an unexpired one-use invitation is mandatory.
  if (action === 'space.join') {
    requireThat(!s.members.some(m => m.id === actorId), '你已在这个空间中')
    requireThat(s.members.length < 20, '空间最多支持 20 位成员')
    const invite = s.invites.find(i => i.token === data.token && i.expiresAt > env.now && i.remaining > 0)
    requireThat(invite, '邀请无效、已过期或已使用', 'FORBIDDEN')
    invite.remaining--; s.members.push({ id: actorId, name: text(data.name, '昵称', 16), role: 'member', preferences: [], allergies: [] }); s.revision++
    return { space: s, result: actorId }
  }
  const actor = memberOf(s, actorId)
  let result: unknown = null
  switch (action) {
    case 'space.rename': manager(s, actorId); s.name = text(data.name, '空间名称', 24); break
    case 'space.invite': {
      manager(s, actorId); const token = env.id(); s.invites = s.invites.filter(i => i.expiresAt > env.now && i.remaining > 0)
      s.invites.push({ token, expiresAt: env.now + 86400000, remaining: 1 }); result = token; break
    }
    case 'space.revokeInvites': manager(s, actorId); s.invites = []; break
    case 'member.update': {
      const id = String(data.id || actorId), target = memberOf(s, id)
      if (id !== actorId) { requireThat(actor.role === 'owner', '只能修改自己的资料', 'FORBIDDEN'); requireThat(data.role === 'admin' || data.role === 'member', '不能直接更改创建者身份'); target.role = data.role }
      else { if (data.name !== undefined) target.name = text(data.name, '昵称', 16); if (data.preferences !== undefined) target.preferences = strings(data.preferences); if (data.allergies !== undefined) target.allergies = strings(data.allergies) }
      break
    }
    case 'member.remove': {
      const id = text(data.id, '成员 ID'); requireThat(id !== s.ownerId, '创建者需要先转移空间')
      requireThat(id === actorId || actor.role === 'owner', '只有创建者能移除其他成员', 'FORBIDDEN'); memberOf(s, id); s.members = s.members.filter(m => m.id !== id); break
    }
    case 'space.transfer': {
      requireThat(actor.role === 'owner', '只有创建者能转移空间', 'FORBIDDEN'); const next = memberOf(s, text(data.id, '成员 ID')); requireThat(next.id !== actorId, '请选择其他成员'); next.role = 'owner'; actor.role = 'admin'; s.ownerId = next.id; break
    }
    default: throw new DomainError('UNKNOWN_ACTION', '不支持的操作')
  }
  s.revision++
  return { space: s, result }
}
