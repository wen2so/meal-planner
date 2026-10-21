import Taro from '@tarojs/taro'
import type { Weather } from '../domain/recommend'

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
export interface GeoLocation {
  latitude: number
  longitude: number
}
const LOCATION_KEY = 'meiwei-yuni.location'
const CITY_CACHE = 'meiwei-yuni.weather.'
const LOCATION_CACHE = 'meiwei-yuni.weather.at.'
const pending = new Map<string, Promise<Weather | null>>()

function validLocation(value: unknown): value is GeoLocation {
  if (!value || typeof value !== 'object') return false
  const location = value as GeoLocation
  return (
    Number.isFinite(location.latitude) &&
    Number.isFinite(location.longitude) &&
    location.latitude >= -90 &&
    location.latitude <= 90 &&
    location.longitude >= -180 &&
    location.longitude <= 180
  )
}
export function savedLocation(): GeoLocation | null {
  try {
    const value = Taro.getStorageSync(LOCATION_KEY)
    return validLocation(value) ? value : null
  } catch {
    return null
  }
}
export function saveLocation(location: GeoLocation) {
  if (!validLocation(location)) throw new Error('定位结果无效')
  Taro.setStorageSync(LOCATION_KEY, {
    latitude: location.latitude,
    longitude: location.longitude,
  })
}
export function clearSavedLocation() {
  Taro.removeStorageSync(LOCATION_KEY)
}

/**
 * 调用微信定位。第一次会触发系统授权；用户拒绝后给出可操作的提示，
 * 已拒绝过时引导到设置页，仍拒绝则让调用方回退到手动城市。
 */
export async function locate(): Promise<GeoLocation> {
  const setting = await Taro.getSetting().catch(
    () => ({ authSetting: {} }) as { authSetting: Record<string, boolean> }
  )
  if (setting.authSetting?.['scope.userLocation'] === false) {
    const modal = await Taro.showModal({
      title: '需要位置权限',
      content: '用于根据当前位置获取天气和饮食推荐。也可以在“调整条件”里手动填写城市。',
      confirmText: '去设置',
      confirmColor: '#345d43',
    })
    if (!modal.confirm) throw new Error('未获得位置权限，可继续使用手动城市')
    const opened = await Taro.openSetting().catch(() => null)
    if (!opened?.authSetting?.['scope.userLocation'])
      throw new Error('未获得位置权限，可继续使用手动城市')
  }
  const result = await Taro.getLocation({
    type: 'wgs84',
    isHighAccuracy: false,
    highAccuracyExpireTime: 4000,
  }).catch(() => {
    throw new Error('定位失败，请检查位置权限后重试')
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
      city,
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
  const value = Taro.getStorageSync(key) as Weather
  return value && Date.now() - value.fetchedAt < 2 * 3600000 ? value : null
}
function loadWeather(key: string, request: () => Promise<Weather | null>) {
  const old = cached(key)
  if (old) return Promise.resolve(old)
  const existing = pending.get(key)
  if (existing) return existing
  const task = request()
    .then((weather) => {
      if (weather) Taro.setStorageSync(key, weather)
      return weather
    })
    .finally(() => pending.delete(key))
  pending.set(key, task)
  return task
}

export async function getWeather(city: string): Promise<Weather | null> {
  if (!city) return null
  return loadWeather(CITY_CACHE + city, async () => {
    let coord = cities[city],
      resolvedCity = city
    if (!coord) {
      try {
        const lookup = await Taro.request<{
          results?: { name: string; latitude: number; longitude: number }[]
        }>({
          url: `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=zh&format=json`,
          timeout: 6000,
        })
        const place = lookup.data.results?.[0]
        if (!place || !Number.isFinite(place.latitude) || !Number.isFinite(place.longitude))
          return null
        coord = [place.latitude, place.longitude]
        resolvedCity = place.name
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
  return loadWeather(LOCATION_CACHE + latitude + ',' + longitude, () =>
    requestWeather(latitude, longitude, label)
  )
}
