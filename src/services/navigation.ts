import type { Screen } from './context'
export const ROUTES: Record<Screen, string> = {
  home: '/pages/index/index',
  menu: '/pages/menu/index',
  inventory: '/pages/inventory/index',
  space: '/pages/profile/index',
  detail: '/pages/detail/index',
  meal: '/pages/meal/index',
  edit: '/pages/edit/index',
  settings: '/pages/settings/index',
  capture: '/pages/capture/index',
  recognition: '/pages/recognition/index',
  recommend: '/pages/recommend/index',
  cooking: '/pages/cooking/index',
  shopping: '/pages/shopping/index',
  complete: '/pages/complete/index',
  history: '/pages/history/index',
  wheel: '/pages/wheel/index',
  review: '/pages/review/index',
}
export const TAB_SCREENS: Screen[] = ['home', 'menu', 'inventory', 'space']
/** 只在 URL 中传递对象标识，避免草稿正文或邀请外的私有资料进入分享链接。 */
export function routeUrl(screen: Screen, id?: string, params: Record<string, string> = {}) {
  const query = { ...params }
  if (id) query[screen === 'detail' || screen === 'edit' ? 'dishId' : 'mealId'] = id
  const text = Object.entries(query)
    .filter(([, v]) => v)
    .map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v))
    .join('&')
  return ROUTES[screen] + (text ? '?' + text : '')
}
