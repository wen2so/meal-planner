/** 客户端生成的请求标识，用于服务端防重和识别任务缓存。 */
export function newId(): string {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12)
}
