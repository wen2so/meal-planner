const fs = require('node:fs')
const path = require('node:path')
const { prepareWechat } = require('./prepare-wechat.cjs')
const root = path.join(__dirname, '..')
const appId = process.env.WECHAT_APP_ID
const cloudEnv = process.env.TARO_APP_CLOUD_ENV
if (!appId && !cloudEnv) {
  console.error('请设置 WECHAT_APP_ID 或 TARO_APP_CLOUD_ENV 后重试。两者均为非密钥配置。')
  process.exit(1)
}
if (appId && !/^wx[0-9a-f]{16}$/i.test(appId)) throw new Error('微信 AppID 格式不正确')
if (cloudEnv && !/^[\w.-]{1,128}$/.test(cloudEnv)) throw new Error('云环境 ID 格式不正确')
if (appId) {
  prepareWechat(root)
  const file = path.join(root, 'project.config.json')
  const project = JSON.parse(fs.readFileSync(file, 'utf8'))
  project.appid = appId
  fs.writeFileSync(file, JSON.stringify(project, null, 2) + '\n')
}
if (cloudEnv) {
  const file = path.join(root, 'config/environment.local.json')
  const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
  fs.writeFileSync(file, JSON.stringify({ ...previous, cloudEnv }, null, 2) + '\n')
}
console.log('微信本地配置已更新，不进入 Git。运行 npm run build:weapp 重新构建。')
