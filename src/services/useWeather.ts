import { useCallback, useEffect, useState } from 'react'
import type { Weather } from '../domain/recommend'
import { useCity } from './city'
import { getWeather, getWeatherAt } from './weather'

/** 城市、天气在首页和搭配页共用；天气失败时仍返回城市状态，不阻断主流程。 */
export function useWeather() {
  const city = useCity()
  const [weather, setWeather] = useState<Weather>()
  const [ready, setReady] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((value) => value + 1), [])
  useEffect(() => {
    if (!city.ready) return
    let live = true
    setReady(false)
    setWeather(undefined)
    const selected = city.selection
    void (
      selected?.location
        ? getWeatherAt(selected.location, selected.city || '当前位置')
        : selected?.city
          ? getWeather(selected.city, selected.province)
          : Promise.resolve(null)
    ).then((value) => {
      if (!live) return
      setWeather(value || undefined)
      setReady(true)
    })
    return () => {
      live = false
    }
  }, [city.ready, city.selection, attempt])
  return { city, weather, ready, reload }
}
