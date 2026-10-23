const {
  createSpace,
  execute,
  copy,
  memberOf,
  requireThat,
  text,
  day,
  DomainError,
} = require('./lib/index.js')

const SAMPLE_PHOTOS = ['salad', 'bowl', 'soup', 'greens']
const PHOTO_PATH = /^spaces\/([\w-]+)\/([\w-]+)\/[\w.-]+\.(?:jpg|jpeg|png|webp)$/i

function publicSpace(space, actorId, now, reviewLimit, assistantLimit = 20) {
  const s = copy(space),
    me = memberOf(s, actorId),
    today = day(now)
  if (me.role === 'member') s.invites = []
  // Receipts contain quota and job state; clients only receive today's counters.
  s.limits = {
    assistant: {
      used: Number(s.receipts['assistant-use:' + actorId + ':' + today] || 0),
      limit: assistantLimit,
    },
    recognize: {
      used: Number(s.receipts['ai-use:' + actorId + ':' + today] || 0),
      limit: 20,
    },
    review: {
      used: Number(s.receipts['review-use:' + actorId + ':' + today] || 0),
      limit: Math.max(0, Number(reviewLimit) || 0),
    },
  }
  s.receipts = {}
  return s
}
function summary(s) {
  return { id: s.id, name: s.name, ownerId: s.ownerId, members: s.members, revision: s.revision }
}
function photosIn(space) {
  return [
    ...(space.dishes || []).map((d) => d.photo),
    ...(space.meals || []).flatMap((m) =>
      [...(m.dishes || []), ...(m.candidates || [])].map((d) => d.photo)
    ),
  ].filter((p) => typeof p === 'string' && p)
}
function assertPhoto(photo, spaceId, actorId, existing = []) {
  if (!photo || SAMPLE_PHOTOS.includes(photo) || existing.includes(photo)) return
  const match = typeof photo === 'string' ? photo.match(PHOTO_PATH) : null
  requireThat(
    match && match[1] === spaceId && match[2] === actorId,
    '请先在自己的餐桌上传照片',
    'FORBIDDEN'
  )
}
function assertSpaceId(value) {
  const spaceId = text(value, '空间 ID', 80)
  requireThat(/^[\w-]+$/.test(spaceId), '空间 ID 不合法')
  return spaceId
}

exports.createHandler = function createHandler(store, recognize, makeEnv, reviewer, assistant) {
  return async function handle(event, actorId) {
    requireThat(actorId, '请先通过微信登录', 'UNAUTHENTICATED')
    requireThat(event && typeof event === 'object', '请求格式不正确')
    const env = makeEnv(),
      data =
        event.data && typeof event.data === 'object' && !Array.isArray(event.data)
          ? event.data
          : {},
      action = String(event.action || '')
    requireThat(
      Buffer.byteLength(JSON.stringify(data), 'utf8') < 80000,
      '请求内容超过 80KB，请分批保存'
    )
    if (action === 'bootstrap') {
      let spaces = await store.list(actorId)
      if (!spaces.length) {
        // Deterministic id keeps concurrent first logins idempotent.
        let s = createSpace('home-' + actorId, '我的家', actorId, '微信用户')
        try {
          await store.create(s)
        } catch {
          s = await store.get(s.id)
          requireThat(s.ownerId === actorId, '无法创建默认空间')
        }
        spaces = [summary(s)]
      }
      const id = spaces.some((s) => s.id === event.spaceId) ? event.spaceId : spaces[0].id,
        space = await store.get(id)
      memberOf(space, actorId)
      return {
        actorId,
        protocolVersion: 2,
        spaces: spaces.map(summary),
        space: publicSpace(space, actorId, env.now, reviewer?.limit || 0, assistant?.limit || 20),
      }
    }
    if (action === 'space.create') {
      requireThat((await store.list(actorId)).length < 20, '最多加入 20 张餐桌')
      const space = createSpace(env.id(), data.name, actorId, data.nickname || '微信用户')
      await store.create(space)
      return {
        space: publicSpace(space, actorId, env.now, reviewer?.limit || 0, assistant?.limit || 20),
      }
    }
    const spaceId = assertSpaceId(event.spaceId)
    if (action === 'space.inviteInfo') {
      const space = await store.get(spaceId),
        token = text(data.token, '邀请码')
      const invite = space.invites.find(
        (i) => i.token === token && i.expiresAt > env.now && i.remaining > 0
      )
      requireThat(invite, '邀请无效、已过期或已使用', 'FORBIDDEN')
      return { invite: { spaceName: space.name, expiresAt: invite.expiresAt } }
    }
    if (action === 'space.get') {
      const space = await store.get(spaceId)
      memberOf(space, actorId)
      return {
        space: publicSpace(space, actorId, env.now, reviewer?.limit || 0, assistant?.limit || 20),
      }
    }
    if (action === 'assistant.start' || action === 'assistant.get') {
      memberOf(await store.get(spaceId), actorId)
      requireThat(assistant, 'AI 助手暂不可用，可以手动继续', 'AI_NOT_CONFIGURED')
      if (data.photo) {
        assertPhoto(data.photo, spaceId, actorId)
        requireThat(data.photo.startsWith('spaces/'), '请先上传照片')
      }
      return {
        task:
          action === 'assistant.start'
            ? await assistant.start(spaceId, actorId, data)
            : await assistant.get(spaceId, actorId, data.taskId),
      }
    }
    if (action === 'execute') {
      let proposal
      let replay = false
      if (event.command === 'meal.applyPlan' && data.taskId) {
        requireThat(assistant, '助手暂不可用')
        const current = await store.get(spaceId)
        replay = !!(
          data.requestId && current.receipts[actorId + ':meal.applyPlan:' + data.requestId]
        )
        proposal = await assistant.proposal(spaceId, actorId, data.taskId, replay)
      }
      const out = await store.update(spaceId, (s) => {
        const command = text(event.command, '操作名称')
        if (command !== 'space.join') memberOf(s, actorId)
        const meal = data.mealId && s.meals.find((m) => m.id === data.mealId)
        if (meal?.candidates?.length && Number(event.protocolVersion || 1) < 2)
          throw new DomainError('CLIENT_UPDATE_REQUIRED', '这餐包含新菜谱，请更新小程序后继续操作')
        if (proposal) {
          requireThat(
            (data.mealId || '') === (proposal.input.mealId || ''),
            '目标餐次已变化，请重新搭配',
            'CONFLICT'
          )
          data.avoids = [
            ...new Set([
              ...(proposal.input.avoids || []),
              ...require('./lib/assistant.js').intentAvoids(proposal.input.text || ''),
            ]),
          ]
          data.inventoryOnly = !!proposal.input.inventoryOnly
          const { assistantContext } = require('./lib/assistant.js')
          const { stableJson } = require('./lib/commands.js')
          const crypto = require('node:crypto')
          const contextHash = crypto
            .createHash('sha256')
            .update(stableJson(assistantContext(s, actorId, proposal.input, env.now)))
            .digest('hex')
          requireThat(
            replay || contextHash === proposal.contextHash,
            '就餐资料已变化，请重新搭配',
            'CONFLICT'
          )
          data.recipes = (proposal.output.dishes || [])
            .filter((d) => d.recipe && data.dishIds?.includes(d.id))
            .map((d) => ({ ...d.recipe, ...(data.recipeEdits?.[d.id] || {}), photo: '', id: d.id }))
          if (!data.mealId)
            Object.assign(data, {
              diners: proposal.input.diners || s.members.map((m) => m.id),
              name: proposal.input.mealName || data.name,
              servings: proposal.input.servings || s.members.length,
              date: proposal.input.date || day(env.now),
            })
        }
        assertPhoto(data.photo, s.id, actorId, photosIn(s))
        if (Array.isArray(data.recipes))
          for (const recipe of data.recipes) assertPhoto(recipe.photo, s.id, actorId, photosIn(s))
        const result = execute(s, actorId, command, data, env)
        requireThat(
          Buffer.byteLength(JSON.stringify(result.space), 'utf8') < 900000,
          '餐桌内容较多，请先整理历史记录'
        )
        return result
      })
      if (event.command === 'meal.confirm' && out.space.aiReviewEnabled && reviewer) {
        const meal = out.space.meals.find((m) => m.id === data.mealId)
        void reviewer
          .start(spaceId, actorId, { mealId: meal.id, revision: meal.revision })
          .catch(() => {})
      }
      return out.space.members.some((m) => m.id === actorId)
        ? {
            space: publicSpace(
              out.space,
              actorId,
              env.now,
              reviewer?.limit || 0,
              assistant?.limit || 20
            ),
            result: out.result,
          }
        : { left: true, result: out.result }
    }
    if (action === 'meal.review' || action === 'meal.review.get') {
      memberOf(await store.get(spaceId), actorId)
      requireThat(reviewer, '这一餐的点评暂不可用，可以继续安排用餐', 'AI_NOT_CONFIGURED')
      return {
        review: await reviewer[action === 'meal.review' ? 'start' : 'get'](spaceId, actorId, data),
      }
    }
    if (action === 'recognize.status') {
      const s = await store.get(spaceId)
      memberOf(s, actorId)
      const record =
        s.receipts['ai-job:' + actorId + ':' + text(data.requestId, '识别请求标识', 100)]
      return {
        jobStatus: record?.status || 'missing',
        ...(record?.status === 'done' ? { draft: record.draft } : {}),
      }
    }
    if (action === 'recognize') {
      requireThat(['成品照片', '菜谱截图', '食材照片'].includes(data.kind), '识别类型不受支持')
      assertPhoto(data.photo, spaceId, actorId)
      requireThat(
        typeof data.photo === 'string' && data.photo.startsWith('spaces/'),
        '请先上传待识别照片'
      )
      const key = 'ai-job:' + actorId + ':' + text(data.requestId, '识别请求标识', 100),
        input = data.kind + ':' + data.photo,
        attempt = env.id() + ':' + env.now,
        usage = 'ai-use:' + actorId + ':' + day(env.now)
      const reservation = await store.update(spaceId, (s) => {
        memberOf(s, actorId)
        const old = s.receipts[key]
        if (old)
          requireThat(
            (old.input || (old.draft && old.draft.kind + ':' + old.draft.photo)) === input,
            '识别内容已变化，请使用新的操作标识',
            'CONFLICT'
          )
        if (old?.status === 'done') return { space: s, result: { cached: old.draft } }
        if (old?.status === 'running' && env.now - old.createdAt < 90000)
          throw new DomainError('PROCESSING', '识别仍在处理中，请稍后重试')
        requireThat(
          Number(s.receipts[usage] || 0) < 20,
          '今天的识别次数用完了（每人每天 20 次），可以手动录入菜品',
          'QUOTA'
        )
        for (const k of Object.keys(s.receipts))
          if (
            k.startsWith('ai-job:') &&
            env.now - (s.receipts[k]?.createdAt || env.now) > 7 * 86400000
          )
            delete s.receipts[k]
        s.receipts[usage] = Number(s.receipts[usage] || 0) + 1
        s.receipts[key] = {
          status: 'running',
          createdAt: env.now,
          input,
          photo: data.photo,
          attempt,
        }
        s.revision++
        return { space: s, result: { run: true } }
      })
      if (reservation.result.cached) return { draft: reservation.result.cached }
      try {
        const draft = await recognize(data.kind, data.photo)
        await store.update(spaceId, (s) => {
          memberOf(s, actorId)
          requireThat(
            s.receipts[key]?.attempt === attempt,
            '识别任务已更新，请重新取回结果',
            'CONFLICT'
          )
          s.receipts[key] = {
            status: 'done',
            createdAt: env.now,
            input,
            photo: data.photo,
            attempt,
            draft,
          }
          s.revision++
          return { space: s, result: null }
        })
        return { draft }
      } catch (error) {
        await store.update(spaceId, (s) => {
          if (s.receipts[key]?.attempt === attempt)
            s.receipts[key] = {
              status: 'failed',
              createdAt: env.now,
              input,
              photo: data.photo,
              attempt,
            }
          return { space: s, result: null }
        })
        if (error.code === 'AI_NOT_CONFIGURED' || error.code === 'AI_FORMAT') throw error
        throw new DomainError('AI_UNAVAILABLE', '识别暂不可用，请重试或手动录入；不会自动保存菜品')
      }
    }
    throw new DomainError('UNKNOWN_ACTION', '不支持的接口')
  }
}
