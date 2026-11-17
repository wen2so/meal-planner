const fs = require('node:fs/promises')
const path = require('node:path')
const crypto = require('node:crypto')
const { memberOf, requireThat, day } = require('./lib/index.js')
const { assistantContext } = require('./lib/assistant.js')
const { stableJson } = require('./lib/commands.js')
const { parseAssistant } = require('./assistant-model.js')
const hash = (value) => crypto.createHash('sha256').update(stableJson(value)).digest('hex')
const FAILURE_MESSAGES = {
  AI_TIMEOUT: '这次等得有点久，可以重试或手动继续',
  AI_UPSTREAM: 'AI 助手暂时没响应，稍后重试或手动继续',
  AI_FORMAT: '这次整理的内容不完整，重试通常就好',
  AI_ERROR: '暂时没能整理好，请重试或手动继续',
}

/** 只保存固定错误分类与 HTTP 状态，不保存异常文本或模型原始响应。 */
function failureDetails(error) {
  const code = ['AI_TIMEOUT', 'AI_UPSTREAM', 'AI_FORMAT'].includes(error?.code)
    ? error.code
    : ['AbortError', 'TimeoutError'].includes(error?.name)
      ? 'AI_TIMEOUT'
      : error instanceof SyntaxError
        ? 'AI_FORMAT'
        : 'AI_ERROR'
  const status = error?.upstreamStatus
  return {
    errorCode: code,
    ...(code === 'AI_UPSTREAM' && Number.isInteger(status) && status >= 100 && status <= 599
      ? { upstreamStatus: status }
      : {}),
    message: FAILURE_MESSAGES[code],
  }
}

/**
 * 每日额度取值：正整数按 1–1000 取整，0 表示不限次数（自己使用时可关闭），
 * 未配置或非法值沿用默认 20 次。
 */
function dailyQuota(value) {
  if (value === undefined || value === null || value === '') return 20
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0) return 20
  if (n === 0) return 0
  return Math.min(1000, Math.max(1, Math.floor(n)))
}

/** 任务单独落盘；业务锁只覆盖预约和保存，模型请求在锁外执行。 */
function createAssistant(store, directory, model, { now = Date.now, dailyLimit = 20 } = {}) {
  const pending = new Map(),
    limit = dailyQuota(dailyLimit),
    // 模型最长等待时间之外留出重试与落盘余量，超时后仍显示为可重试的中断任务。
    interruptedAfter = Math.max(120000, (Number(model.timeoutMs) || 90000) * 2 + 30000)
  const file = (id) => {
    requireThat(/^[a-f0-9]{64}$/.test(String(id)), '助手任务标识不正确')
    return path.join(directory, id + '.json')
  }
  async function read(id) {
    try {
      return JSON.parse(await fs.readFile(file(id), 'utf8'))
    } catch (e) {
      if (e.code === 'ENOENT') return null
      throw e
    }
  }
  async function write(record) {
    await fs.mkdir(directory, { recursive: true })
    const dest = file(record.id),
      tmp = dest + '.' + crypto.randomUUID() + '.tmp'
    await fs.writeFile(tmp, JSON.stringify(record))
    await fs.rename(tmp, dest)
  }
  async function all() {
    await fs.mkdir(directory, { recursive: true })
    const records = []
    for (const f of await fs.readdir(directory)) {
      if (!/^[a-f0-9]{64}\.json$/.test(f)) continue
      // 损坏任务应中止严格扫描，避免清理掉仍有引用的图片。
      records.push(JSON.parse(await fs.readFile(path.join(directory, f), 'utf8')))
    }
    return records
  }
  function publicTask(r) {
    const interrupted = r.status === 'running' && now() - r.createdAt > interruptedAfter
    return {
      id: r.id,
      kind: r.input.kind,
      status: interrupted ? 'failed' : r.status,
      createdAt: r.createdAt,
      contextHash: r.contextHash,
      output: r.output,
      errorCode: r.errorCode,
      message: interrupted ? '任务已中断，可以重试' : r.message,
    }
  }
  async function authorized(spaceId, actor, id) {
    memberOf(await store.get(spaceId), actor)
    const r = await read(id)
    requireThat(r && r.spaceId === spaceId && r.actor === actor, '找不到这次助手任务', 'FORBIDDEN')
    requireThat(now() - r.createdAt < 7 * 86400000, '这次建议已过期，请重新整理', 'CONFLICT')
    return r
  }
  async function get(spaceId, actor, id) {
    return publicTask(await authorized(spaceId, actor, id))
  }
  async function proposal(spaceId, actor, id, replay = false) {
    const r = await authorized(spaceId, actor, id)
    requireThat(r.status === 'done' && r.input.kind === 'meal.plan', '请先等待搭配准备好')
    const context = assistantContext(await store.get(spaceId), actor, r.input, now())
    requireThat(
      replay || hash(context) === r.contextHash,
      '就餐资料或食材已变化，请核对后重新搭配',
      'CONFLICT'
    )
    return r
  }
  async function start(spaceId, actor, raw) {
    const s = await store.get(spaceId)
    memberOf(s, actor)
    const input = { ...raw }
    delete input.retry
    const context = assistantContext(s, actor, input, now())
    const contextHash = hash(context)
    const id = hash({ actor, spaceId, input, contextHash, version: model.version || 'test-1' })
    let previous
    if (input.previousTaskId) {
      previous = await authorized(spaceId, actor, input.previousTaskId)
      requireThat(
        previous.status === 'done' && previous.input.kind === 'meal.plan',
        '原搭配还未准备好'
      )
    }
    const reservation = await store.update(spaceId, (current) => {
      memberOf(current, actor)
      requireThat(
        hash(assistantContext(current, actor, input, now())) === contextHash,
        '资料已变化，请重新整理',
        'CONFLICT'
      )
      return { space: current }
    })
    // 使用同一空间锁串行化任务文件和额度，跨进程清理同时受维护闸门保护。
    let record,
      launch = false
    await store.withMaintenance(() =>
      store.withLock('assistant:' + spaceId, async () => {
        const old = await read(id)
        if (
          old &&
          (old.status === 'done' ||
            (old.status === 'running' && now() - old.createdAt < interruptedAfter) ||
            !raw.retry)
        ) {
          record = old
          return
        }
        requireThat(model.available !== false, 'AI 助手暂不可用，可以手动继续', 'AI_NOT_CONFIGURED')
        // 已持有维护闸门，直接使用空间锁读写，避免重复获取同一闸门。
        await store.withLock(spaceId, async () => {
          const current = await store.read(spaceId),
            usage = 'assistant-use:' + actor + ':' + day(now())
          // limit 为 0 时不限次数，也不写额度回执，避免自己使用时留下无用计数。
          if (limit) {
            requireThat(
              Number(current.receipts[usage] || 0) < limit,
              '今天的助手次数已用完，可以手动继续',
              'QUOTA'
            )
            current.receipts[usage] = Number(current.receipts[usage] || 0) + 1
            current.revision++
          }
          record = {
            id,
            spaceId,
            actor,
            input,
            contextHash,
            createdAt: now(),
            attempt: crypto.randomUUID(),
            status: 'running',
          }
          await write(record)
          if (limit) await store.write(spaceId, current)
          launch = true
        })
        const records = (await all())
          .filter(
            (r) =>
              r.actor === actor &&
              r.spaceId === spaceId &&
              r.id !== id &&
              (r.status !== 'running' || now() - r.createdAt > interruptedAfter)
          )
          .sort((a, b) => b.createdAt - a.createdAt)
        for (let i = 0; i < records.length; i++)
          if (i >= 59 || now() - records[i].createdAt >= 7 * 86400000)
            await fs.unlink(file(records[i].id))
      })
    )
    if (launch) {
      const attempt = record.attempt
      const task = (async () => {
        let output, failure
        try {
          output = parseAssistant(
            await model({ ...context, previous: previous?.output, swapId: input.swapId }, input),
            context
          )
          if (input.swapId && previous?.output?.dishes) {
            const replacement = output.dishes?.[0]
            requireThat(replacement, '没有找到替换菜品')
            if (replacement.recipe) replacement.id = 'ai-' + crypto.randomUUID()
            output.dishes = previous.output.dishes.map((d) =>
              d.id === input.swapId ? replacement : d
            )
            requireThat(
              new Set(output.dishes.map((d) => d.id)).size === output.dishes.length,
              '替换菜品重复，请换个要求'
            )
          }
        } catch (error) {
          output = undefined
          failure = failureDetails(error)
        }
        await store.withMaintenance(() =>
          store.withLock('assistant:' + spaceId, async () => {
            const current = await read(id)
            if (current?.attempt === attempt)
              await write({ ...current, status: output ? 'done' : 'failed', output, ...failure })
          })
        )
      })()
        .catch(() => {})
        .finally(() => pending.delete(id))
      pending.set(id, task)
    }
    return publicTask(record)
  }
  async function referencedPhotos() {
    return (await all())
      .filter((r) => now() - r.createdAt < 7 * 86400000)
      .map((r) => r.input.photo)
      .filter(Boolean)
  }
  return {
    start,
    get,
    proposal,
    referencedPhotos,
    limit,
    waitForIdle: () => Promise.allSettled([...pending.values()]),
  }
}
module.exports = { createAssistant }
