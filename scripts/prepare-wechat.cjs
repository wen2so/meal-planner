const fs = require('node:fs')
const path = require('node:path')

function prepareWechat(root = path.join(__dirname, '..')) {
  const target = path.join(root, 'project.config.json')
  try {
    fs.copyFileSync(
      path.join(root, 'project.config.example.json'),
      target,
      fs.constants.COPYFILE_EXCL
    )
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
}

if (require.main === module) {
  prepareWechat()
  console.log('本地微信配置已就绪；已有设置会保留，project.config.json 不进入 Git。')
}

module.exports = { prepareWechat }
