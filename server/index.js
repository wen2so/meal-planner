const http = require('node:http')
const path = require('node:path')
const crypto = require('node:crypto')
const { memberOf, DomainError } = require('./lib/index.js')
const { FileStore } = require('./store.js')
const { createStorage } = require('./storage.js')
const { exchangeCode, signSession, verifySession } = require('./auth.js')
const { createHandler, publicSpace } = require('./handler.js')
const { makeMealReviewModel } = require('./meal-review-model.js')
const { createMealReviewer } = require('./meal-review.js')
const { makeAssistantModel } = require('./assistant-model.js')
const { createAssistant } = require('./assistant.js')
const { createWeather } = require('./weather.js')

const BODY_LIMIT = 12 * 1024 * 1024
const MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}
function json(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  })
  res.end(body)
}
function readJson(req) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] || 0)
    if (declared && declared > BODY_LIMIT) return reject(new Error('请求体过大'))
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > BODY_LIMIT) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (!chunks.length) return resolve({})
      try {
        const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        resolve(value && typeof value === 'object' && !Array.isArray(value) ? value : {})
      } catch {
        reject(new Error('请求格式不正确'))
      }
    })
    req.on('error', reject)
  })
}
function bearer(req) {
  const header = String(req.headers.authorization || ''),
    match = header.match(/^Bearer\s+(.+)$/i)
  return match ? match[1] : ''
}
function baseUrl(env, req) {
  if (env.PUBLIC_BASE_URL) return String(env.PUBLIC_BASE_URL).replace(/\/$/, '')
  const forwarded = String(req.headers['x-forwarded-proto'] || '')
      .split(',')[0]
      .trim(),
    protocol = forwarded || (req.socket.encrypted ? 'https' : 'http')
  return protocol + '://' + String(req.headers.host || 'localhost')
}
function collectPhotoUrls(space) {
  const photos = [
    ...(space?.dishes || []).map((d) => d.photo),
    ...(space?.meals || []).flatMap((m) =>
      [...(m.dishes || []), ...(m.candidates || [])].map((d) => d.photo)
    ),
  ]
  return [...new Set(photos.filter((p) => typeof p === 'string' && p.startsWith('spaces/')))]
}
function statusFor(code) {
  if (code === 'UNAUTHENTICATED') return 401
  if (code === 'FORBIDDEN') return 403
  if (code === 'NOT_FOUND') return 404
  if (code === 'CONFLICT' || code === 'PROCESSING') return 409
  if (code === 'INSUFFICIENT_STOCK' || code === 'QUOTA') return 422
  if (code === 'AGENT_DISABLED') return 503
  if (code === 'CAPACITY') return 413
  if (code === 'SERVER_ERROR' || code === 'DB_SETUP') return 500
  return 400
}

function createServer(options = {}) {
  const env = options.env || process.env,
    appId = env.WECHAT_APP_ID,
    appSecret = env.WECHAT_APP_SECRET,
    secret = env.SESSION_SECRET
  if (!appId || !appSecret) throw new Error('请配置 WECHAT_APP_ID 与 WECHAT_APP_SECRET')
  if (!secret || secret.length < 24) throw new Error('请配置至少 24 个字符的 SESSION_SECRET')
  if (env.PUBLIC_BASE_URL && !/^https?:\/\/[^\s]+$/i.test(env.PUBLIC_BASE_URL))
    throw new Error('PUBLIC_BASE_URL 必须是 http(s) URL')
  const dataDir = path.resolve(env.DATA_DIR || path.join(__dirname, 'data')),
    storageDir = path.resolve(env.STORAGE_DIR || path.join(dataDir, 'storage')),
    store = new FileStore(path.join(dataDir, 'spaces')),
    storage = createStorage({
      directory: storageDir,
      driver: env.STORAGE_DRIVER || 'local',
      oss: {
        region: env.OSS_REGION,
        bucket: env.OSS_BUCKET,
        accessKeyId: env.OSS_ACCESS_KEY_ID,
        accessKeySecret: env.OSS_ACCESS_KEY_SECRET,
        endpoint: env.OSS_ENDPOINT,
        prefix: env.OSS_PREFIX || 'meiwei-yuni/',
        publicBaseUrl: env.OSS_PUBLIC_BASE_URL,
        expires: env.OSS_URL_EXPIRES,
      },
    }),
    reviewer = createMealReviewer(store, makeMealReviewModel(env, options.fetcher || fetch), {
      dailyLimit: env.AI_REVIEW_DAILY_LIMIT,
    }),
    assistant = createAssistant(
      store,
      path.join(dataDir, 'assistant'),
      makeAssistantModel(storage, env, options.fetcher || fetch),
      { dailyLimit: env.AI_ASSISTANT_DAILY_LIMIT }
    ),
    weather = createWeather(options.fetcher || fetch),
    makeEnv = () => ({
      now: Date.now(),
      id: () => crypto.randomUUID(),
      random: () => crypto.randomInt(0, 0x100000000) / 0x100000000,
    }),
    handler = createHandler(store, makeEnv, reviewer, assistant)
  let agent = null
  try {
    const { createRuntime } = require('./agent-lib/src/index.js')
    agent = createRuntime({
      store,
      storage,
      weather,
      env,
      makeEnv,
      dataDir,
      models: options.agentModels,
    })
  } catch (error) {
    if (env.AGENT_ENABLED === '1')
      console.error(new Date().toISOString(), 'agent unavailable', error.message)
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost'),
        pathname = url.pathname
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        })
        res.end()
        return
      }
      if (req.method === 'GET' && pathname === '/health') {
        json(res, 200, {
          ok: true,
          service: 'meiwei-yuni',
          apiVersion: 2,
          features: [
            'assistant.tasks',
            'assistant.images',
            'pantry.presence',
            'recipes.simple',
            'meal.shared-menu',
            ...(agent?.enabled ? ['agent.v1'] : []),
          ],
        })
        return
      }
      if (req.method === 'GET' && pathname === '/weather') {
        const current = await weather.lookup({
          latitude: url.searchParams.get('latitude'),
          longitude: url.searchParams.get('longitude'),
          city: url.searchParams.get('city'),
          province: url.searchParams.get('province'),
        })
        json(res, 200, { ok: true, weather: current })
        return
      }
      if (req.method === 'GET' && pathname.startsWith('/uploads/')) {
        if (storage.driver !== 'local')
          throw new DomainError('NOT_FOUND', '图片由 OSS 提供，请使用响应中的图片地址')
        const fileId = decodeURIComponent(pathname.slice('/uploads/'.length)),
          buffer = await storage.read(fileId).catch((error) => {
            if (error.code === 'ENOENT') throw new DomainError('NOT_FOUND', '图片不存在')
            throw error
          })
        res.writeHead(200, {
          'Content-Type':
            MIME[path.extname(fileId).slice(1).toLowerCase()] || 'application/octet-stream',
          'Content-Length': buffer.length,
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Access-Control-Allow-Origin': '*',
        })
        res.end(buffer)
        return
      }
      if (req.method === 'GET' && pathname === '/api/agent/events') {
        const actorId = verifySession(bearer(req), secret)
        if (!actorId) throw new DomainError('UNAUTHENTICATED', '登录已过期，请重新打开小程序')
        if (!agent?.enabled)
          throw new DomainError('AGENT_DISABLED', '对话服务暂不可用，可以先用页面里的功能')
        await agent.stream(req, res, url, actorId)
        return
      }
      if (req.method !== 'POST') throw new DomainError('METHOD_NOT_ALLOWED', '只支持 POST 请求')

      const body = await readJson(req),
        action = pathname.replace(/^\/api\//, '').replace(/\//g, '.')
      if (!pathname.startsWith('/api/')) throw new DomainError('NOT_FOUND', '接口不存在')
      if (action === 'login') {
        const user = await exchangeCode(body.code, appId, appSecret, options.fetcher || fetch),
          token = signSession(user.actorId, secret)
        json(res, 200, { ok: true, token, actorId: user.actorId })
        return
      }
      const actorId = verifySession(bearer(req), secret)
      if (!actorId) throw new DomainError('UNAUTHENTICATED', '登录已过期，请重新打开小程序')

      if (action === 'upload') {
        const spaceId = String(body.spaceId || ''),
          space = await store.get(spaceId)
        memberOf(space, actorId)
        const raw = String(body.data || '')
        if (!raw || raw.length > 9 * 1024 * 1024) throw new DomainError('INVALID', '图片数据过大')
        const buffer = Buffer.from(raw, 'base64')
        if (!buffer.length) throw new DomainError('INVALID', '图片内容为空')
        const fileId = await storage.save(
          spaceId,
          actorId,
          buffer,
          String(body.ext || '')
            .replace(/^\./, '')
            .toLowerCase()
        )
        json(res, 200, { ok: true, fileId, url: storage.url(fileId, baseUrl(env, req)) })
        return
      }

      if (action.startsWith('agent.')) {
        if (!agent?.enabled)
          throw new DomainError('AGENT_DISABLED', '对话服务暂不可用，可以先用页面里的功能')
        const out = await agent.handle(action, body, actorId),
          payload = { ok: true, ...out }
        if (out.space) {
          const photos = collectPhotoUrls(out.space)
          payload.space = publicSpace(
            out.space,
            actorId,
            Date.now(),
            reviewer?.limit || 0,
            assistant?.limit ?? 20
          )
          payload.urls = Object.fromEntries(
            photos.map((photo) => [photo, storage.url(photo, baseUrl(env, req))])
          )
        }
        json(res, 200, payload)
        return
      }

      const event = {
        action,
        spaceId: body.spaceId,
        command: body.command,
        data: body.data,
        protocolVersion: body.protocolVersion,
      }
      if (action === 'space.create') {
        event.data = { name: body.name, nickname: body.nickname }
      }
      const result = await handler(event, actorId),
        photos = collectPhotoUrls(result.space),
        urls = Object.fromEntries(
          photos.map((photo) => [photo, storage.url(photo, baseUrl(env, req))])
        )
      json(res, 200, { ok: true, ...result, urls })
    } catch (error) {
      const code =
          error.code || (/不存在/.test(String(error.message)) ? 'NOT_FOUND' : 'SERVER_ERROR'),
        status = statusFor(code)
      if (status >= 500) console.error(new Date().toISOString(), code, error.message)
      json(res, status, {
        ok: false,
        error: {
          code,
          message: code === 'SERVER_ERROR' ? '服务暂不可用，请稍后重试' : error.message,
        },
      })
    }
  })
  return { server, store, storage, reviewer, assistant, weather, agent }
}

if (require.main === module) {
  const port = Number(process.env.PORT || 8787)
  const { server } = createServer()
  server.listen(port, () => {
    console.log(`美味予你服务已启动：http://127.0.0.1:${port}`)
  })
}

module.exports = { createServer }
