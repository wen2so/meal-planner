const crypto = require('node:crypto')

const TOKEN_TTL = 30 * 86400000

function actorIdFromOpenId(openid) {
  return crypto.createHash('sha256').update(openid).digest('hex').slice(0, 32)
}

function signSession(actorId, secret, now = Date.now(), ttl = TOKEN_TTL) {
  if (!/^[a-f0-9]{32}$/.test(actorId)) throw new Error('用户标识无效')
  if (!secret || secret.length < 24) throw new Error('SESSION_SECRET 至少需要 24 个字符')
  const payload = actorId + '.' + (now + ttl),
    body = Buffer.from(payload).toString('base64url'),
    signature = crypto.createHmac('sha256', secret).update(body).digest('base64url')
  return body + '.' + signature
}

function verifySession(token, secret, now = Date.now()) {
  if (typeof token !== 'string' || !secret) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [body, signature] = parts,
    expected = crypto.createHmac('sha256', secret).update(body).digest('base64url'),
    given = Buffer.from(signature),
    want = Buffer.from(expected)
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return null
  const payload = Buffer.from(body, 'base64url').toString('utf8'),
    [actorId, expiresAt] = payload.split('.')
  if (!/^[a-f0-9]{32}$/.test(actorId) || !Number.isFinite(Number(expiresAt))) return null
  return Number(expiresAt) > now ? actorId : null
}

function codedError(message, code) {
  const error = new Error(message)
  error.code = code
  return error
}

async function exchangeCode(code, appId, appSecret, fetcher = fetch) {
  if (!code || typeof code !== 'string' || code.length > 128)
    throw codedError('缺少有效的微信登录 code', 'LOGIN_FAILED')
  if (!appId || !appSecret)
    throw codedError('服务端尚未配置 WECHAT_APP_ID 与 WECHAT_APP_SECRET', 'LOGIN_NOT_CONFIGURED')
  const url = new URL('https://api.weixin.qq.com/sns/jscode2session')
  url.searchParams.set('appid', appId)
  url.searchParams.set('secret', appSecret)
  url.searchParams.set('js_code', code)
  url.searchParams.set('grant_type', 'authorization_code')
  const response = await fetcher(url, { signal: AbortSignal.timeout(8000) }).catch(() => {
    throw codedError('微信登录服务暂不可用，请稍后重试', 'LOGIN_UNAVAILABLE')
  })
  if (!response.ok) throw codedError('微信登录服务暂不可用，请稍后重试', 'LOGIN_UNAVAILABLE')
  const data = await response.json().catch(() => null)
  if (!data?.openid)
    throw codedError(data?.errmsg || '微信登录失败，请重新打开小程序', 'LOGIN_FAILED')
  return { actorId: actorIdFromOpenId(data.openid) }
}

module.exports = { TOKEN_TTL, actorIdFromOpenId, signSession, verifySession, exchangeCode }
