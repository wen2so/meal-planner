import Taro from '@tarojs/taro'
import type { Weather } from '../domain/recommend'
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
const pending = new Map<string, Promise<Weather | null>>()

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
    if (!interactive) throw new Error('未开启定位，可手动选择省市')
    const modal = await Taro.showModal({
      title: '需要位置权限',
      content: '用于获取当前城市和天气。也可以手动选择省份和城市。',
      confirmText: '去设置',
      confirmColor: '#365b43',
    })
    if (!modal.confirm) throw new Error('未开启定位，可手动选择省市')
    const opened = await Taro.openSetting().catch(() => null)
    if (!opened?.authSetting?.['scope.userLocation']) throw new Error('未开启定位，可手动选择省市')
  }
  const result = await Taro.getLocation({
    type: 'wgs84',
    isHighAccuracy: false,
    highAccuracyExpireTime: 4000,
  }).catch(() => {
    throw new Error('定位失败，可重试或手动选择省市')
  })
  const location = { latitude: result.latitude, longitude: result.longitude }
  if (!validLocation(location)) throw new Error('定位结果无效，请重试')
  return location
}

async function requestWeather(
  latitude: number,
  longitude: number,
  city: string
): Promise<Weather | null> {
  try {
    const response = await Taro.request<{
      current: { temperature_2m: number; weather_code: number }
    }>({
      url: `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code&timezone=Asia%2FShanghai`,
      timeout: 6000,
    })
    if (response.statusCode !== 200 || !Number.isFinite(response.data.current?.temperature_2m))
      return null
    return {
      city: simplifiedCityText(city),
      latitude,
      longitude,
      temperature: response.data.current.temperature_2m,
      code: response.data.current.weather_code,
      fetchedAt: Date.now(),
    }
  } catch {
    return null
  }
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
    let coord = cities[city.replace(/市$/, '')],
      resolvedCity = city
    if (!coord) {
      try {
        const lookup = await Taro.request<{
          results?: { name: string; latitude: number; longitude: number }[]
        }>({
          url: `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(province ? city + ',' + province : city)}&countryCode=CN&count=1&language=zh&format=json`,
          timeout: 6000,
        })
        const place = lookup.data.results?.[0]
        if (!place || !Number.isFinite(place.latitude) || !Number.isFinite(place.longitude))
          return null
        coord = [place.latitude, place.longitude]
      } catch {
        return null
      }
    }
    return requestWeather(coord[0], coord[1], resolvedCity)
  })
}

export async function getWeatherAt(
  location: GeoLocation,
  label = '当前位置'
): Promise<Weather | null> {
  if (!validLocation(location)) return null
  const latitude = Math.round(location.latitude * 100) / 100,
    longitude = Math.round(location.longitude * 100) / 100
  return loadWeather(LOCATION_CACHE + latitude + ',' + longitude + ':' + label, () =>
    requestWeather(latitude, longitude, label)
  )
}
