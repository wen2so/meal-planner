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
const pending = new Map<string, Promise<Weather | null>>()
export async function getWeather(city: string): Promise<Weather | null> {
  const cached = Taro.getStorageSync('meiwei-yuni.weather.' + city) as Weather
  if (cached && Date.now() - cached.fetchedAt < 2 * 3600000) return cached
  if (pending.has(city)) return pending.get(city)!
  const request = (async () => {
    try {
      let coord = cities[city],
        resolvedCity = city
      if (!coord) {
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
      }
      const r = await Taro.request<{ current: { temperature_2m: number; weather_code: number } }>({
        url: `https://api.open-meteo.com/v1/forecast?latitude=${coord[0]}&longitude=${coord[1]}&current=temperature_2m,weather_code&timezone=Asia%2FShanghai`,
        timeout: 6000,
      })
      if (r.statusCode !== 200 || !Number.isFinite(r.data.current?.temperature_2m)) return null
      const weather = {
        city: resolvedCity,
        latitude: coord[0],
        temperature: r.data.current.temperature_2m,
        code: r.data.current.weather_code,
        fetchedAt: Date.now(),
      }
      Taro.setStorageSync('meiwei-yuni.weather.' + city, weather)
      return weather
    } catch {
      return null
    } finally {
      pending.delete(city)
    }
  })()
  pending.set(city, request)
  return request
}
