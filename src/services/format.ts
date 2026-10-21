import { day } from '../domain'

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function parseDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const time = Date.parse(value + 'T00:00:00Z')
  return Number.isNaN(time) ? null : time
}

/** 把 YYYY-MM-DD 转成“今天 / 明天 / 10 月 23 日”这样的中文日期。 */
export function friendlyDate(value: string, now = Date.now()) {
  const time = parseDay(value)
  if (time === null) return value
  const today = day(now),
    diff = Math.round((time - Date.parse(today + 'T00:00:00Z')) / 86400000)
  if (diff === 0) return '今天'
  if (diff === 1) return '明天'
  if (diff === -1) return '昨天'
  const [, month, date] = value.split('-')
  if (value.slice(0, 4) === today.slice(0, 4)) return `${Number(month)} 月 ${Number(date)} 日`
  return `${value.slice(0, 4)} 年 ${Number(month)} 月 ${Number(date)} 日`
}

/** 历史记录里使用带星期的短日期。 */
export function dateWithWeek(value: string) {
  const time = parseDay(value)
  if (time === null) return value
  const [, month, date] = value.split('-'),
    weekday = WEEK[new Date(time).getUTCDay()]
  return `${Number(month)} 月 ${Number(date)} 日 ${weekday}`
}

export function monthLabel(value: string) {
  if (!/^\d{4}-\d{2}/.test(value)) return value
  const [year, month] = value.split('-')
  return `${year} 年 ${Number(month)} 月`
}

export function mealSlot(now = Date.now()): '早餐' | '午餐' | '晚餐' | '夜宵' {
  const hour = new Date(now + 8 * 3600000).getUTCHours()
  if (hour >= 5 && hour < 10) return '早餐'
  if (hour >= 10 && hour < 15) return '午餐'
  if (hour >= 15 && hour < 21) return '晚餐'
  return '夜宵'
}

export function dayGreeting(now = Date.now()) {
  const slot = mealSlot(now)
  return slot === '早餐' ? '早上' : slot === '午餐' ? '中午' : slot === '晚餐' ? '今晚' : '夜深了'
}

export function formatDateTime(value: number) {
  const date = new Date(value),
    hour = String(date.getHours()).padStart(2, '0'),
    minute = String(date.getMinutes()).padStart(2, '0')
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日 ${hour}:${minute}`
}
