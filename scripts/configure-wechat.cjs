const fs = require('node:fs')
const path = require('node:path')
const { prepareWechat } = require('./prepare-wechat.cjs')
const root = path.join(__dirname, '..')
const appId = process.env.WECHAT_APP_ID
if (!appId) {
  console.error('请设置 WECHAT_APP_ID 后重试；也可以直接编辑本地 project.config.json。')
  process.exit(1)
}
if (!/^wx[0-9a-f]{16}$/i.test(appId)) throw new Error('微信 AppID 格式不正确')
prepareWechat(root)
const file = path.join(root, 'project.config.json')
const project = JSON.parse(fs.readFileSync(file, 'utf8'))
project.appid = appId
fs.writeFileSync(file, JSON.stringify(project, null, 2) + '\n')
console.log('微信本地配置已更新，不进入 Git。运行 npm run build:weapp 重新构建。')
