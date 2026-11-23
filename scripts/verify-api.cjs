const fs = require('node:fs')
const path = require('node:path')

/** 发布前核对目标服务的接口能力，避免只更新小程序后才发现图片接口尚未上线。 */
async function verifyApi(base, fetcher = fetch) {
  if (!/^https?:\/\/[^\s]+$/i.test(base || '')) throw new Error('请配置 TARO_APP_API_BASE')
  const response = await fetcher(base.replace(/\/$/, '') + '/health', {
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) throw new Error('餐桌服务健康检查失败')
  const health = await response.json()
  if (
    health.ok !== true ||
    health.apiVersion !== 2 ||
    !Array.isArray(health.features) ||
    !health.features.includes('assistant.images')
  )
    throw new Error('目标服务尚未发布新版图片助手。请先部署当前 API，再发布小程序。')
  if (process.env.VERIFY_AGENT === '1' && !health.features.includes('agent.v1'))
    throw new Error('目标服务尚未启用首页对话。请确认 AGENT_ENABLED=1 且已部署 agent-lib。')
  if (
    process.env.VERIFY_PANTRY === '1' &&
    !['pantry.presence', 'recipes.simple', 'meal.shared-menu'].every((feature) =>
      health.features.includes(feature)
    )
  )
    throw new Error('目标服务尚未发布食材清单、精简菜谱和共享菜单。')
  return health
}
if (require.main === module) {
  let base = process.env.TARO_APP_API_BASE
  if (!base) {
    try {
      base = JSON.parse(
        fs.readFileSync(path.join(__dirname, '../config/environment.local.json'), 'utf8')
      ).apiBase
    } catch {
      /* 交给统一的配置提示。 */
    }
  }
  verifyApi(base)
    .then(() => {
      console.log('餐桌 API 版本与图片助手接口已就绪。')
    })
    .catch((error) => {
      console.error(error.message)
      process.exitCode = 1
    })
}
module.exports = { verifyApi }
