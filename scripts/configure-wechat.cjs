const fs = require('node:fs')
const path = require('node:path')
const { prepareWechat } = require('./prepare-wechat.cjs')
const root = path.join(__dirname, '..')
const appId = process.env.WECHAT_APP_ID
const apiBase = String(process.env.TARO_APP_API_BASE || '').replace(/\/$/, '')
if (!appId && !apiBase) {
  console.error(
    '请设置 WECHAT_APP_ID 或 TARO_APP_API_BASE 后重试；两者均为非密钥配置，也可以直接编辑本地配置。'
  )
  process.exit(1)
}
if (appId && !/^wx[0-9a-f]{16}$/i.test(appId)) throw new Error('微信 AppID 格式不正确')
if (apiBase && !/^https?:\/\/[^\s]+$/i.test(apiBase)) throw new Error('服务地址必须是 http(s) URL')
prepareWechat(root)
const file = path.join(root, 'project.config.json')
const project = JSON.parse(fs.readFileSync(file, 'utf8'))
if (appId) {
  project.appid = appId
  fs.writeFileSync(file, JSON.stringify(project, null, 2) + '\n')
}
if (apiBase) {
  const local = path.join(root, 'config/environment.local.json')
  const previous = fs.existsSync(local) ? JSON.parse(fs.readFileSync(local, 'utf8')) : {}
  fs.writeFileSync(local, JSON.stringify({ ...previous, apiBase }, null, 2) + '\n')
}
console.log(
  '本地配置已更新，不进入 Git。' +
    (apiBase ? ' 已启用自建服务模式。' : '') +
    ' 运行 npm run build:weapp 重新构建。'
)
