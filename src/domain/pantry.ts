import { day, requireThat, text } from './index.ts'
import { foodName } from './foods.ts'
import { INPUT_LIMITS } from './validation.ts'
import type { Space } from './index.ts'

export interface PantryItem {
  name: string
  present: boolean
}

/** Initialize the list from existing records on its first write. */
export function pantryItems(space: Pick<Space, 'batches' | 'pantry'>, now: number): PantryItem[] {
  if (space.pantry) return space.pantry
  const today = day(now)
  const items = new Map<string, PantryItem>()
  for (const batch of space.batches || []) {
    const name = foodName(batch.name)
    if (batch.expiresOn && batch.expiresOn < today) continue
    if (batch.qty > 0 || !items.has(name)) items.set(name, { name, present: batch.qty > 0 })
  }
  return [...items.values()]
}

export function setPantry(space: Space, data: Record<string, unknown>, now: number): PantryItem[] {
  const present = data.present
  requireThat(typeof present === 'boolean', '请选择家里有或已用完')
  requireThat(
    Array.isArray(data.names) && data.names.length > 0 && data.names.length <= 40,
    '每次请填写 1–40 种食材'
  )
  const names = [
    ...new Set(data.names.map((name) => foodName(text(name, '食材名称', INPUT_LIMITS.ingredient)))),
  ]
  const items = names.map((name) => ({ name, present }))
  const remaining = pantryItems(space, now).filter((item) => !names.includes(item.name))
  space.pantry = [...items, ...remaining]
  return items
}
