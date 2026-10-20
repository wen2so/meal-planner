import { defineConfig } from '@tarojs/cli'

export default defineConfig({
  projectName: 'shike-meal-planner',
  date: '2026-10-20',
  designWidth: 390,
  deviceRatio: { 390: 750 / 390 },
  sourceRoot: 'src',
  outputRoot: `dist/${process.env.TARO_ENV || 'weapp'}`,
  framework: 'react',
  compiler: 'webpack5',
  cache: { enable: false },
  defineConstants: { APP_CLOUD_ENV: JSON.stringify(process.env.TARO_APP_CLOUD_ENV || '') },
  mini: {},
  h5: {
    publicPath: '/',
    staticDirectory: 'static',
    router: { mode: 'hash' },
    devServer: { host: '127.0.0.1', port: 10086 },
    htmlPluginOption: { title: '食刻 · 一起好好吃' }
  }
})
