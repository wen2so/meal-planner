import type { Space } from './index.ts'

/** 防重、流水与抽签只需保留最近一段；系统额度和点评记录单独处理。 */
export interface RetentionLimits {
  receipts: number
  movements: number
  draws: number
}

export const DEFAULT_RETENTION: RetentionLimits = {
  receipts: 120,
  movements: 300,
  draws: 100,
}

export const COMPACT_RETENTION: RetentionLimits = {
  receipts: 20,
  movements: 50,
  draws: 20,
}

function today(now: number) {
  return new Date(now + 8 * 3600000).toISOString().slice(0, 10)
}
const isSystemReceipt = (key: string) =>
  key.startsWith('meal-review:') ||
  key.startsWith('review-use:') ||
  key.startsWith('assistant-use:')

/**
 * 清理不参与界面回看的内部记录：过期邀请、过期额度、旧防重回执、旧流水和旧抽签。
 * 完成餐次的回执可以丢弃，重复完成仍会被餐次状态拒绝；点评记录保留给点评接口自行维护。
 */
export function pruneSpace(s: Space, now: number, limits: RetentionLimits = DEFAULT_RETENTION) {
  const day = today(now)
  s.invites = (s.invites || []).filter((i) => i.expiresAt > now && i.remaining > 0)
  for (const key of Object.keys(s.receipts)) {
    if (
      (key.startsWith('review-use:') || key.startsWith('assistant-use:')) &&
      !key.endsWith(':' + day)
    )
      delete s.receipts[key]
  }
  const records = Object.keys(s.receipts).filter(
    (key) => !isSystemReceipt(key) && !key.startsWith('body:')
  )
  const keep = new Set(records.slice(-limits.receipts))
  for (const key of records) {
    if (keep.has(key)) continue
    delete s.receipts[key]
    delete s.receipts['body:' + key]
  }
  for (const key of Object.keys(s.receipts)) {
    if (key.startsWith('body:') && !s.receipts[key.slice(5)]) delete s.receipts[key]
  }
  s.movements = (s.movements || []).slice(0, limits.movements)
  s.draws = (s.draws || []).slice(0, limits.draws)
}
