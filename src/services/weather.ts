import Taro from '@tarojs/taro'
import { theme } from './theme'
import type { Weather } from '../domain/recommend'
import { cityNameCandidates, pickGeocode } from '../domain/geocode'
import { simplifiedCityText, validLocation } from './city-data'
import type { GeoLocation } from './city-data'

export const cities: Record<string, [number, number]> = {
  杭州: [30.27, 120.15],
  北京: [39.9, 116.41],
  上海: [31.23, 121.47],
  广州: [23.13, 113.26],
  深圳: [22.54, 114.06],
  成都: [30.57, 104.07],
  武汉: [30.59, 114.3],
  南京: [32.06, 118.8],
  西安: [34.34, 108.94],
}
const CITY_CACHE = 'meiwei-yuni.weather.'
const LOCATION_CACHE = 'meiwei-yuni.weather.at.'
const TIMEOUT = 6000
/** 中转可能依次解析城市和查询天气，等待时间要覆盖服务端 8 秒解析预算加 6 秒上游超时。 */
const RELAY_TIMEOUT = 20000
/** 真机不允许直接请求境外接口，失败后短时间内改由自建服务中转查询。 */
const DIRECT_BLOCK = 10 * 60 * 1000
const SERVER_BASE = String(typeof APP_API_BASE === 'undefined' ? '' : APP_API_BASE).replace(
  /\/$/,
  ''
)
const pending = new Map<string, Promise<Weather | null>>()
let directBlockedAt = 0
const canTryDirect = () => Date.now() - directBlockedAt >= DIRECT_BLOCK
const blockDirect = () => {
  directBlockedAt = Date.now()
}
/** 其他境外请求失败（如城市逆解析被真机拦下）时，直接改用自建服务，避免多等一次超时。 */
export const skipDirectWeather = () => {
  blockDirect()
}
interface CurrentWeather {
  temperature: number
  code: number
  latitude: number
  longitude: number
}
const validCurrent = (value: unknown): value is CurrentWeather => {
  const current = value as CurrentWeather
  return (
    !!current &&
    typeof current === 'object' &&
    Number.isFinite(current.temperature) &&
    Number.isFinite(current.code) &&
    Number.isFinite(current.latitude) &&
    Number.isFinite(current.longitude)
  )
}

/** WMO 天气代码的简短中文说明，只用于界面提示。 */
export function weatherText(code: number): string {
  if (code === 0) return '晴'
  if (code <= 2) return '多云'
  if (code === 3) return '阴'
  if (code <= 48) return '有雾'
  if (code <= 57) return '细雨'
  if (code <= 67) return '有雨'
  if (code <= 77) return '有雪'
  if (code <= 82) return '阵雨'
  if (code <= 86) return '阵雪'
  return '雷雨'
}

/**
 * 首次通过微信请求定位授权；自动定位遇到已拒绝权限时安静回退，
 * 只有用户主动重新定位，才引导进入设置。
 */
export async function locate(interactive = false): Promise<GeoLocation> {
  const setting = await Taro.getSetting().catch(
    () => ({ authSetting: {} }) as { authSetting: Record<string, boolean> }
  )
  if (setting.authSetting?.['scope.userLocation'] === false) {
    if (!interactive) throw new Error('还没开定位，可以手动选省市')
    const modal = await Taro.showModal({
      title: '需要位置权限',
      content: '允许后能知道你所在的城市和天气。也可以手动选省份和城市。',
      confirmText: '去设置',
      confirmColor: theme.accent,
    })
    if (!modal.confirm) throw new Error('还没开定位，可以手动选省市')
    const opened = await Taro.openSetting().catch(() => null)
    if (!opened?.authSetting?.['scope.userLocation']) throw new Error('还没开定位，可以手动选省市')
  }
  const result = await Taro.getLocation({
    type: 'wgs84',
    isHighAccuracy: false,
    highAccuracyExpireTime: 4000,
  }).catch(() => {
    throw new Error('定位没成功，可以重试或手动选省市')
  })
  const location = { latitude: result.latitude, longitude: result.longitude }
  if (!validLocation(location)) throw new Error('定位结果不对，再试一次')
  return location
}

async function requestJson<T>(url: string, timeout = TIMEOUT): Promise<T | null> {
  try {
    const response = await Taro.request<T>({ url, timeout })
    return response.statusCode === 200 ? response.data : null
  } catch {
    return null
  }
}

async function directWeather(latitude: number, longitude: number): Promise<CurrentWeather | null> {
  const data = await requestJson<{ current?: { temperature_2m: number; weather_code: number } }>(
    `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code&timezone=Asia%2FShanghai`
  )
  const current = data?.current
  return current && Number.isFinite(current.temperature_2m) && Number.isFinite(current.weather_code)
    ? {
        latitude,
        longitude,
        temperature: current.temperature_2m,
        code: current.weather_code,
      }
    : null
}

/** 地名库对中文名的收录不统一，按候选名依次直查，任意一次拿到坐标即返回。 */
async function directPlace(
  city: string,
  province: string
): Promise<{ latitude: number; longitude: number } | null> {
  for (const candidate of cityNameCandidates(city)) {
    const data = await requestJson<{ results?: unknown }>(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(candidate)}&countryCode=CN&count=5&language=zh&format=json`
    )
    const place = pickGeocode(data?.results, province)
    if (place) return place
  }
  return null
}

/** 直连不可用时经自建服务查询；服务端只做本次查询和短时缓存。 */
async function relayWeather(query: string): Promise<CurrentWeather | null> {
  if (!SERVER_BASE) return null
  const data = await requestJson<{ weather?: CurrentWeather }>(
    `${SERVER_BASE}/weather?${query}`,
    RELAY_TIMEOUT
  )
  return validCurrent(data?.weather) ? data.weather : null
}

async function currentWeather(latitude: number, longitude: number): Promise<CurrentWeather | null> {
  if (canTryDirect()) {
    const direct = await directWeather(latitude, longitude)
    if (direct) return direct
    blockDirect()
  }
  return relayWeather(`latitude=${latitude}&longitude=${longitude}`)
}

function toWeather(current: CurrentWeather | null, city: string): Weather | null {
  return current
    ? {
        city: simplifiedCityText(city),
        latitude: current.latitude,
        longitude: current.longitude,
        temperature: current.temperature,
        code: current.code,
        fetchedAt: Date.now(),
      }
    : null
}

function cached(key: string): Weather | null {
  try {
    const value = Taro.getStorageSync(key) as Weather
    return value && Date.now() - value.fetchedAt < 2 * 3600000
      ? { ...value, city: simplifiedCityText(value.city || '') }
      : null
  } catch {
    return null
  }
}
function loadWeather(key: string, request: () => Promise<Weather | null>) {
  const old = cached(key)
  if (old) return Promise.resolve(old)
  const existing = pending.get(key)
  if (existing) return existing
  const task = request()
    .then((weather) => {
      try {
        if (weather) Taro.setStorageSync(key, weather)
      } catch {
        /* 缓存失败不影响本次天气和用餐建议。 */
      }
      return weather
    })
    .catch(() => null)
    .finally(() => pending.delete(key))
  pending.set(key, task)
  return task
}

export async function getWeather(city: string, province = ''): Promise<Weather | null> {
  if (!city) return null
  return loadWeather(CITY_CACHE + province + ':' + city, async () => {
    const known = cities[city.replace(/市$/, '')]
    if (known) return toWeather(await currentWeather(known[0], known[1]), city)
    const place = canTryDirect() ? await directPlace(city, province) : null
    if (!place) blockDirect()
    if (place) return toWeather(await currentWeather(place.latitude, place.longitude), city)
    return toWeather(
      await relayWeather(
        `city=${encodeURIComponent(city)}&province=${encodeURIComponent(province)}`
      ),
      city
    )
  })
}

export async function getWeatherAt(
  location: GeoLocation,
  label = '当前位置'
): Promise<Weather | null> {
  if (!validLocation(location)) return null
  const latitude = Math.round(location.latitude * 100) / 100,
    longitude = Math.round(location.longitude * 100) / 100
  return loadWeather(LOCATION_CACHE + latitude + ',' + longitude + ':' + label, async () =>
    toWeather(await currentWeather(latitude, longitude), label)
  )
}
