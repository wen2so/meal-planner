export interface LocalDraft<T> {
  value: T
  at: number
  revision?: number
}
export function draftKey(actor: string, space: string, object: string, field: string): string {
  return 'meiwei-yuni.draft:' + JSON.stringify([actor, space, object, field])
}
/** 只恢复同类型且七天内的草稿；旧版本仍保留，交给界面提示用户核对。 */
export function restoreDraft<T>(record: unknown, initial: T, now: number): LocalDraft<T> {
  const value = record as LocalDraft<T> | undefined
  if (
    !value ||
    !Number.isFinite(value.at) ||
    now - value.at > 7 * 86400000 ||
    now < value.at ||
    typeof value.value !== typeof initial ||
    Array.isArray(value.value) !== Array.isArray(initial) ||
    (typeof initial === 'object' && initial !== null && value.value === null)
  )
    return { value: initial, at: now }
  return {
    ...value,
    value:
      initial && typeof initial === 'object' && !Array.isArray(initial)
        ? { ...initial, ...value.value }
        : value.value,
  }
}
