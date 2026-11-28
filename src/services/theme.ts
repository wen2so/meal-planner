/**
 * Astryx Core 令牌在 JS 侧的最小镜像。
 * 只有 Canvas、Switch、showModal 这类必须传色值的接口才从这里取值；
 * 其余样式一律在 styles/tokens.css 中维护。
 */
export const theme = {
  accent: '#3e481d',
  accentSoft: '#e9edd9',
  backgroundBody: '#f0f0e0',
  backgroundSurface: '#ffffff',
  backgroundMuted: '#f0f0e0',
  textPrimary: '#3e481d',
  textSecondary: '#5a6b2a',
  border: '#dce3ce',
  wheel: ['#e8ecd8', '#f0f0e0', '#dde4cd', '#ffffff', '#e9edd9'],
} as const
