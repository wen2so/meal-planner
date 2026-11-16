import {
  amount,
  normalizeIngredient,
  validDate,
  text,
  day,
  requireThat,
  mealOf,
  canManageMeal,
} from './index.ts'
import type { Space, Env, Ingredient, Batch } from './index.ts'
import { stableJson } from './commands.ts'
export function applyInventory(
  s: Space,
  actorId: string,
  action: string,
  data: Record<string, unknown>,
  env: Env
): unknown {
  const m = action === 'meal.complete' ? mealOf(s, data.mealId) : null
  if (m) requireThat(canManageMeal(s, actorId, m), '只有发起人或管理员能完成这一餐', 'FORBIDDEN')
  const key =
    action === 'meal.complete'
      ? 'complete:' + m!.id
      : actorId + ':' + action + ':' + text(data.requestId, '操作标识', 100)
  if (Object.prototype.hasOwnProperty.call(s.receipts, key)) {
    if (s.receipts['body:' + key])
      requireThat(
        s.receipts['body:' + key] === stableJson(data),
        '操作内容已变化，请重新提交',
        'CONFLICT'
      )
    return s.receipts[key]
  }
  if (data.inventoryRevision !== undefined)
    requireThat(
      data.inventoryRevision === (s.inventoryRevision || 0),
      '食材库存刚有变化，请核对最新数量',
      'CONFLICT'
    )
  let result: unknown = null
  function add(raw: Ingredient, place: string, expiresOn: string, reason: string) {
    const i = normalizeIngredient(raw)
    requireThat(['冷藏', '冷冻', '常温'].includes(place), '存放位置请选择冷藏、冷冻或常温')
    if (expiresOn) validDate(expiresOn)
    const b: Batch = { ...i, id: env.id(), place, expiresOn, createdAt: env.now }
    s.batches.push(b)
    s.movements.unshift({
      id: env.id(),
      batchId: b.id,
      name: b.name,
      delta: b.qty,
      unit: b.unit,
      reason,
      actorId,
      at: env.now,
    })
    return b.id
  }
  if (action === 'stock.addMany') {
    requireThat(
      Array.isArray(data.items) && data.items.length > 0 && data.items.length <= 40,
      '每次请入库 1–40 项食材'
    )
    result = (data.items as (Ingredient & { place: string; expiresOn?: string })[]).map((i) =>
      add(i, i.place, i.expiresOn || '', '批量入库')
    )
  } else if (action === 'stock.add')
    result = add(
      data as unknown as Ingredient,
      text(data.place, '存放位置'),
      String(data.expiresOn || ''),
      '手动入库'
    )
  else if (action === 'stock.update') {
    const b = s.batches.find((b) => b.id === data.id)
    requireThat(b, '这批食材不存在或已被移除')
    const place = text(data.place ?? b.place, '存放位置')
    requireThat(['冷藏', '冷冻', '常温'].includes(place), '存放位置请选择冷藏、冷冻或常温')
    const expiresOn = data.expiresOn === undefined ? b.expiresOn : String(data.expiresOn || '')
    if (expiresOn) validDate(expiresOn)
    const name = normalizeIngredient({
      name: text(data.name ?? b.name, '食材名称', 24),
      qty: 1,
      unit: b.unit,
    }).name
    let delta = 0
    if (data.qty !== undefined) {
      requireThat(
        b.qty === Number(data.expectedQty),
        '这批食材刚有变动，请刷新后重新盘点',
        'CONFLICT'
      )
      const qty = amount(data.qty, '实际余量', true)
      delta = Math.round((qty - b.qty) * 1000) / 1000
      b.qty = qty
    }
    const changed = name !== b.name || place !== b.place || expiresOn !== b.expiresOn
    b.name = name
    b.place = place
    b.expiresOn = expiresOn
    if (delta || changed)
      s.movements.unshift({
        id: env.id(),
        batchId: b.id,
        name: b.name,
        delta,
        unit: b.unit,
        reason: delta ? (data.reason === 'discard' ? '丢弃' : '盘点修正') : '信息更正',
        actorId,
        at: env.now,
      })
    result = b.id
  } else if (action === 'stock.delete') {
    const b = s.batches.find((batch) => batch.id === data.id)
    requireThat(b, '这批食材不存在或已被删除')
    requireThat(b.qty === Number(data.expectedQty), '食材余量已变化，请刷新后重试', 'CONFLICT')
    s.batches = s.batches.filter((batch) => batch.id !== b.id)
    s.movements.unshift({
      id: env.id(),
      batchId: b.id,
      name: b.name,
      delta: -b.qty,
      unit: b.unit,
      reason: '删除库存记录',
      actorId,
      at: env.now,
    })
    result = b.id
  } else if (action === 'stock.adjust') {
    const b = s.batches.find((b) => b.id === data.id)
    requireThat(b, '这批食材不存在或已被移除')
    requireThat(
      b.qty === Number(data.expectedQty),
      '这批食材刚有变动，请刷新后重新盘点',
      'CONFLICT'
    )
    const qty = amount(data.qty, '实际余量', true),
      delta = qty - b.qty
    b.qty = qty
    s.movements.unshift({
      id: env.id(),
      batchId: b.id,
      name: b.name,
      delta,
      unit: b.unit,
      reason: data.reason === 'discard' ? '丢弃' : '盘点修正',
      actorId,
      at: env.now,
    })
    result = b.id
  } else if (action === 'purchase.confirm') {
    const meal = mealOf(s, data.mealId)
    requireThat(['collecting', 'cooking'].includes(meal.status), '这次用餐已结束，请使用手动入库')
    requireThat(
      Array.isArray(data.items) && data.items.length > 0 && data.items.length <= 40,
      '请选择 1–40 项实际购买的食材'
    )
    result = (data.items as (Ingredient & { place?: string; expiresOn?: string })[]).map((i) =>
      add(i, i.place || '冷藏', i.expiresOn || '', '采购入库 · ' + meal.name)
    )
  } else if (action === 'meal.complete') {
    requireThat(m!.status === 'cooking', '先确认菜单，做完后再记录实际消耗')
    requireThat(data.revision === m!.revision, '餐次已被修改，请刷新后重试', 'CONFLICT')
    requireThat(Array.isArray(data.consumed) && data.consumed.length <= 80, '请核对实际消耗')
    const combined = new Map<string, Ingredient>()
    for (const raw of data.consumed as Ingredient[]) {
      const qty = amount(raw.qty, '实际消耗', true)
      if (!qty) continue
      const i = normalizeIngredient(raw),
        k = i.name + '|' + i.unit,
        old = combined.get(k)
      combined.set(k, { ...i, qty: Math.round(((old?.qty || 0) + qty) * 1000) / 1000 })
    }
    const consumed = [...combined.values()]
    for (const i of consumed) {
      let left = i.qty
      const batches = s.batches
        .filter(
          (b) =>
            b.name === i.name &&
            b.unit === i.unit &&
            b.qty > 0 &&
            (!b.expiresOn || b.expiresOn >= day(env.now))
        )
        .sort(
          (a, b) =>
            (a.expiresOn || '9999').localeCompare(b.expiresOn || '9999') ||
            a.createdAt - b.createdAt
        )
      requireThat(
        batches.reduce((n, b) => n + b.qty, 0) + 0.00001 >= left,
        `库存不足：${i.name}（${i.unit}），请登记实际采购或修改用量`,
        'INSUFFICIENT_STOCK'
      )
      for (const b of batches) {
        if (left <= 0) break
        const used = Math.min(left, b.qty)
        b.qty = Math.round((b.qty - used) * 1000) / 1000
        left = Math.round((left - used) * 1000) / 1000
        s.movements.unshift({
          id: env.id(),
          batchId: b.id,
          name: b.name,
          delta: -used,
          unit: b.unit,
          reason: '用餐消耗 · ' + m!.name,
          actorId,
          at: env.now,
        })
      }
    }
    m!.status = 'completed'
    m!.consumed = consumed
    m!.feedback = data.feedback ? text(data.feedback, '用餐反馈', 200) : ''
    m!.feedbackExplicit = !!m!.feedback
    m!.completedAt = env.now
    m!.revision++
    result = m!.id
  }
  s.receipts[key] = result
  s.receipts['body:' + key] = stableJson(data)
  if (action !== 'meal.complete' || m!.consumed?.length)
    s.inventoryRevision = (s.inventoryRevision || 0) + 1
  return result
}
