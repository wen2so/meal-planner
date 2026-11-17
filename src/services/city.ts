import Taro, { useDidShow } from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { CityController, reverseCity, validCityPreference } from './city-data'
import { locate, skipDirectWeather } from './weather'

const KEY = 'meiwei-yuni.city-preference'
export const cityPreference = new CityController({
  read: () => {
    try {
      const value: unknown = Taro.getStorageSync(KEY)
      return validCityPreference(value) ? value : null
    } catch {
      return null
    }
  },
  write: (value) => {
    try {
      Taro.setStorageSync(KEY, value)
    } catch {
      /* 本机存储不足时仍使用本次选择。 */
    }
  },
  locate,
  reverse: async ({ latitude, longitude }) => {
    // 免费客户端接口仅接受设备本次取得的位置，不发送历史坐标或从服务端代查。
    const result = await Taro.request({
      url: `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=zh`,
      timeout: 6000,
    }).catch(() => null)
    if (!result || result.statusCode !== 200) {
      // 真机不允许直接请求境外域名，天气也改走自建服务。
      skipDirectWeather()
      return null
    }
    return reverseCity(result.data)
  },
})

export function useCity() {
  const [state, setState] = useState(cityPreference.snapshot)
  useEffect(() => {
    const unsubscribe = cityPreference.subscribe(setState)
    setState(cityPreference.snapshot())
    void cityPreference.ensure()
    return unsubscribe
  }, [])
  useDidShow(() => {
    void cityPreference.ensure()
  })
  return state
}
