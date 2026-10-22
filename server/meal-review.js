const crypto = require('node:crypto')
const { memberOf, day, requireThat, DomainError } = require('./lib/index.js')
const { mealReviewContext } = require('./lib/meal-review.js')
const { stableJson } = require('./lib/commands.js')
const { parseMealReview } = require('./meal-review-model.js')

/** 短锁预约、锁外点评；记录绑定事实摘要，旧响应不会被当作当前菜单的点评。 */
function createMealReviewer(store, model, { now = Date.now, dailyLimit = 5 } = {}) {
  const pending = new Map()
  const limit = Math.max(1, Math.min(20, Math.floor(Number(dailyLimit) || 5)))
  const keyFor = (context, spaceId) =>
    'meal-review:' +
    crypto
      .createHash('sha256')
      .update(stableJson({ spaceId, context, version: model.version || 'test-1' }))
      .digest('hex')
  const menuSignature = (dishes, servings, diners, date) =>
    crypto
      .createHash('sha256')
      .update(
        stableJson({
          dishes: dishes
            .map((d) => ({ id: d.id, revision: d.revision }))
            .sort((a, b) => a.id.localeCompare(b.id)),
          servings,
          diners: [...diners].sort(),
          date,
        })
      )
      .digest('hex')
  const publicRecord = (record) => {
    if (!record) return { status: 'missing' }
    return {
      status:
        record.status === 'running' && now() - record.createdAt > 90000 ? 'failed' : record.status,
      contextHash: record.contextHash,
      createdAt: record.createdAt,
      ...record.output,
      message:
        record.message ||
        (record.status === 'running' && now() - record.createdAt > 90000
          ? '点评任务已中断，可以重新点评'
          : undefined),
      dishes: record.dishes,
      hardChecks: record.hardChecks,
      servings: record.servings,
      dinersCount: record.dinersCount,
    }
  }
  function contextFor(s, actor, input) {
    try {
      return mealReviewContext(s, actor, input, now())
    } catch (error) {
      if (error.code) throw error
      throw new DomainError('CONFLICT', error.message)
    }
  }
  async function get(spaceId, actor, input) {
    const s = await store.get(spaceId)
    memberOf(s, actor)
    const meal = input.mealId && s.meals.find((m) => m.id === input.mealId)
    if (meal?.status === 'completed') {
      const signature = menuSignature(meal.dishes, meal.servings, meal.diners, meal.date)
      const rows = Object.entries(s.receipts)
        .filter(
          ([key, r]) =>
            key.startsWith('meal-review:') && r.mealId === meal.id && r.menuSignature === signature
        )
        .map(([, r]) => r)
        .sort((a, b) => b.createdAt - a.createdAt)
      return publicRecord(rows[0])
    }
    const context = contextFor(s, actor, input)
    return publicRecord(s.receipts[keyFor(context, spaceId)])
  }
  async function start(spaceId, actor, input) {
    // 配置检查前仍校验空间身份，避免通过未授权请求探测私有餐次。
    memberOf(await store.get(spaceId), actor)
    requireThat(
      model.available !== false,
      '这一餐的点评暂不可用，可以继续安排用餐',
      'AI_NOT_CONFIGURED'
    )
    const at = now()
    const reservation = await store.update(spaceId, (s) => {
      const context = contextFor(s, actor, input),
        key = keyFor(context, spaceId),
        old = s.receipts[key]
      if (old?.status === 'done' || (old?.status === 'running' && at - old.createdAt < 90000))
        return { space: s, result: { key, record: old } }
      if (old?.status === 'failed' && !input.retry)
        return { space: s, result: { key, record: old } }
      const usage = 'review-use:' + actor + ':' + day(at)
      requireThat(
        Number(s.receipts[usage] || 0) < limit,
        `今天的点评次数用完了（每人每天 ${limit} 次），可以调整菜单或明天再看`,
        'QUOTA'
      )
      for (const [k, r] of Object.entries(s.receipts)) {
        if (
          k.startsWith('meal-review:') &&
          r.status !== 'running' &&
          at - r.createdAt > 30 * 86400000
        )
          delete s.receipts[k]
        if (k.startsWith('review-use:') && !k.endsWith(day(at))) delete s.receipts[k]
      }
      const rows = Object.keys(s.receipts)
        .filter((k) => k.startsWith('meal-review:') && s.receipts[k].status !== 'running')
        .sort((a, b) => s.receipts[b].createdAt - s.receipts[a].createdAt)
      rows.slice(59).forEach((k) => delete s.receipts[k])
      const record = {
        status: 'running',
        contextHash: key.slice('meal-review:'.length),
        createdAt: at,
        attempt: crypto.randomUUID(),
        mealId: input.mealId,
        modelVersion: model.version || 'test-1',
        rulesVersion: context.version,
        menuSignature: menuSignature(
          context.dishes,
          context.servings,
          input.mealId ? s.meals.find((m) => m.id === input.mealId).diners : input.diners,
          context.date
        ),
        dishes: context.dishes.map((d) => ({ id: d.id, name: d.name })),
        hardChecks: context.hardChecks,
        servings: context.servings,
        dinersCount: context.dinersCount,
      }
      s.receipts[key] = record
      s.receipts[usage] = Number(s.receipts[usage] || 0) + 1
      s.revision++
      return { space: s, result: { key, record, context } }
    })
    const { key, record, context } = reservation.result
    if (context) {
      const task = (async () => {
        let output, message
        try {
          output = parseMealReview(JSON.stringify(await model(context)), context)
        } catch {
          message = '点评暂不可用，可以重试或继续安排用餐'
        }
        await store.update(spaceId, (s) => {
          if (s.receipts[key]?.attempt === record.attempt) {
            s.receipts[key] = { ...record, status: output ? 'done' : 'failed', output, message }
            s.revision++
          }
          return { space: s }
        })
      })()
        .catch(async () => {
          await store
            .update(spaceId, (s) => {
              if (s.receipts[key]?.attempt === record.attempt)
                s.receipts[key] = {
                  ...record,
                  status: 'failed',
                  message: '点评未能保存，请稍后重试或整理餐桌记录',
                }
              return { space: s }
            })
            .catch(() => {})
        })
        .finally(() => {
          if (pending.get(key) === task) pending.delete(key)
        })
      pending.set(key, task)
    }
    return publicRecord(record)
  }
  return { get, start, waitForIdle: () => Promise.allSettled([...pending.values()]), limit }
}
module.exports = { createMealReviewer }
