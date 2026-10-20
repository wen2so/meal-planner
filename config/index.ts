import { defineConfig } from '@tarojs/cli'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
const localFile = resolve(__dirname, 'environment.local.json')
const cloudEnv =
  process.env.TARO_APP_CLOUD_ENV ||
  (existsSync(localFile) ? JSON.parse(readFileSync(localFile, 'utf8')).cloudEnv : '') ||
  ''
if (cloudEnv && !/^[\w.-]{1,128}$/.test(cloudEnv)) throw new Error('云环境 ID 格式不正确')

export default defineConfig({
  projectName: 'meiwei-yuni',
  date: '2026-10-20',
  designWidth: 390,
  deviceRatio: { 390: 750 / 390 },
  sourceRoot: 'src',
  outputRoot: `dist/${process.env.TARO_ENV || 'weapp'}`,
  framework: 'react',
  compiler: 'webpack5',
  cache: { enable: false },
  defineConstants: { APP_CLOUD_ENV: JSON.stringify(cloudEnv) },
  mini: {},
  h5: {
    publicPath: '/',
    staticDirectory: 'static',
    router: { mode: 'hash' },
    postcss: {
      pxtransform: {
        enable: true,
        config: { baseFontSize: 20, minRootSize: 1, maxRootSize: 20.8 },
      },
    },
    devServer: { host: '127.0.0.1', port: 10086 },
    htmlPluginOption: { title: '美味予你 · 一起好好吃' },
  },
})
