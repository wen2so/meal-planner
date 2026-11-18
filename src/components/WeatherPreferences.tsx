import { useState } from 'react'
import { View, Text, Button, Picker } from '@tarojs/components'
import { cityPreference } from '../services/city'
import { useWeather } from '../services/useWeather'
import { weatherText } from '../services/weather'
import { Link, Primary, notify } from './ui'
import { Icon } from './Icon'
export function WeatherPreferences() {
  const { city: state, weather, ready: weatherReady, reload } = useWeather()
  const [open, setOpen] = useState(false)
  const selection = state.selection
  const cityLabel = selection?.city || (selection?.location ? '当前位置' : '')
  const weatherLine = weather
    ? `${weather.city || selection?.city || '当前位置'} ${Math.round(weather.temperature)}° ${weatherText(weather.code)}`
    : ''
  return (
    <View className="city-control">
      <Button
        className="city-trigger"
        onClick={() => setOpen(true)}
        aria-label="调整所在城市和天气"
      >
        <Icon name="map-pin" />
        <Text>
          {state.loading && !cityLabel
            ? '定位中…'
            : weather
              ? `${cityLabel || weather.city} · ${Math.round(weather.temperature)}°`
              : cityLabel || '选择城市'}
        </Text>
        <Icon name="chevron-down" />
      </Button>
      {open && (
        <View className="sheet-mask" onClick={() => setOpen(false)}>
          <View className="sheet city-sheet" onClick={(e) => e.stopPropagation()}>
            <View className="sheet-body">
              <View className="sheet-handle" />
              <View className="row between">
                <Text className="sheet-title">所在城市</Text>
                <Button
                  className="icon-button"
                  onClick={() => setOpen(false)}
                  aria-label="关闭城市设置"
                >
                  <Icon name="x" />
                </Button>
              </View>
              <Text className="muted">用来查天气、搭配这一餐，也可以手动改。</Text>
              {!!weatherLine && <Text className="weather-now">{weatherLine}</Text>}
              <Picker
                mode="region"
                level="city"
                value={
                  selection?.province && selection.city ? [selection.province, selection.city] : []
                }
                onChange={(e) => {
                  const [province, city] = e.detail.value
                  try {
                    cityPreference.select({ province, city })
                  } catch (error) {
                    void notify((error as Error).message)
                  }
                }}
              >
                <View className="city-region-row">
                  <View>
                    <Text className="field-label">省份和城市</Text>
                    <Text>
                      {selection?.city
                        ? [...new Set([selection.province, selection.city])]
                            .filter(Boolean)
                            .join(' · ')
                        : '选择'}
                    </Text>
                  </View>
                  <Icon name="chevron-right" />
                </View>
              </Picker>
              <View className="row between">
                <Text className="small-muted">
                  {selection?.source === 'manual'
                    ? '当前是手动选择'
                    : state.loading
                      ? '正在获取当前位置…'
                      : '按当前位置查天气'}
                </Text>
                <Link
                  onClick={async () => {
                    if (state.loading) return
                    const next = await cityPreference.refresh(true)
                    if (next.error) void notify(next.error)
                  }}
                >
                  {state.loading ? '定位中…' : '重新定位'}
                </Link>
              </View>
              {weatherReady &&
                !weather &&
                !state.loading &&
                !!(selection?.location || selection?.city) && (
                  <View className="row between">
                    <Text className="field-help">天气暂时没查到</Text>
                    <Link onClick={reload}>重试</Link>
                  </View>
                )}
              {!!state.error && <Text className="field-help">{state.error}</Text>}
            </View>
            <View className="sheet-footer">
              <Primary onClick={() => setOpen(false)}>完成</Primary>
            </View>
          </View>
        </View>
      )}
    </View>
  )
}
