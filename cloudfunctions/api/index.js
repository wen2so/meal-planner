const cloud = require('wx-server-sdk')
const crypto = require('node:crypto')
const { createHandler } = require('./handler')
const { makeVision } = require('./vision')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database(),
  collection = db.collection('spaces')
const store = {
  async list(actorId) {
    const response = await collection
      .where({ memberIds: db.command.all([actorId]) })
      .field({
        'state.id': true,
        'state.name': true,
        'state.ownerId': true,
        'state.members': true,
        'state.revision': true,
      })
      .limit(100)
      .get()
    return response.data.map((d) => d.state)
  },
  async get(id) {
    const r = await collection.doc(id).get()
    if (!r.data?.state) throw new Error('共享空间不存在')
    return r.data.state
  },
  async create(space) {
    await collection.add({
      data: { _id: space.id, state: space, memberIds: space.members.map((m) => m.id) },
    })
  },
  async update(id, change) {
    return db.runTransaction(async (tx) => {
      const ref = tx.collection('spaces').doc(id),
        r = await ref.get()
      if (!r.data?.state) throw new Error('共享空间不存在')
      const out = change(r.data.state)
      await ref.set({ data: { state: out.space, memberIds: out.space.members.map((m) => m.id) } })
      return out
    })
  },
}
const handler = createHandler(store, makeVision(cloud), () => ({
  now: Date.now(),
  id: () => crypto.randomUUID(),
  random: () => crypto.randomInt(0, 0x100000000) / 0x100000000,
}))
exports.main = async (event) => {
  try {
    const { OPENID } = cloud.getWXContext()
    if (!OPENID)
      return { ok: false, error: { code: 'UNAUTHENTICATED', message: '请从微信小程序登录后访问' } }
    const actorId = crypto.createHash('sha256').update(OPENID).digest('hex').slice(0, 32),
      result = await handler(event, actorId)
    const photos = [
      ...(result.space?.dishes || []).map((d) => d.photo),
      ...(result.space?.meals || []).flatMap((m) => m.dishes.map((d) => d.photo)),
      result.draft?.photo,
    ].filter((p) => typeof p === 'string' && p.startsWith('cloud://'))
    const urls = {}
    for (let i = 0; i < photos.length; i += 50) {
      const r = await cloud.getTempFileURL({
        fileList: [...new Set(photos.slice(i, i + 50))].map((fileID) => ({ fileID, maxAge: 3600 })),
      })
      for (const f of r.fileList) if (f.status === 0) urls[f.fileID] = f.tempFileURL
    }
    return { ok: true, ...result, urls }
  } catch (error) {
    return {
      ok: false,
      error: {
        code: error.code || 'SERVER_ERROR',
        message: error.code ? error.message : '服务暂不可用，请稍后重试',
      },
    }
  }
}
