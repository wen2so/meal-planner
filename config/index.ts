import { defineConfig } from '@tarojs/cli'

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
  mini: {},
})
