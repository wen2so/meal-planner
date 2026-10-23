import { defineConfig } from '@tarojs/cli'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const localFile = resolve(__dirname, 'environment.local.json')
let localApiBase = ''
try {
  localApiBase = JSON.parse(readFileSync(localFile, 'utf8')).apiBase || ''
} catch {
  localApiBase = ''
}
const apiBase = String(process.env.TARO_APP_API_BASE || localApiBase || '').replace(/\/$/, '')
if (apiBase && !/^https?:\/\/[^\s]+$/i.test(apiBase)) throw new Error('服务地址必须是 http(s) URL')

export default defineConfig({
  projectName: 'meiwei-yuni',
  date: '2026-10-20',
  designWidth: 390,
  deviceRatio: { 390: 750 / 390 },
  sourceRoot: 'src',
  outputRoot: 'dist/weapp',
  framework: 'react',
  compiler: 'webpack5',
  cache: { enable: false },
  defineConstants: { APP_API_BASE: JSON.stringify(apiBase) },
  mini: {
    // 原生逻辑像素配合弹性布局，保证窄屏正文和触控区域不随屏宽缩小。
    postcss: { pxtransform: { enable: false } },
    // 微信 <image> 对 Data URI 的支持因客户端版本而异，图标统一输出为文件。
    imageUrlLoaderOption: { limit: -1 },
  },
})
