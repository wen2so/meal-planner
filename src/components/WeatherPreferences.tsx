import { useState } from 'react'
import { View, Text } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { savedLocation, locate, saveLocation, clearSavedLocation } from '../services/weather'
import { FormSheet, Link, notify } from './ui'
import { Icon } from './Icon'
export function WeatherPreferences() {
  const [city, setCity] = useState(String(Taro.getStorageSync('meiwei-yuni.city') || ''))
  const [located, setLocated] = useState(!!savedLocation()),
    [editing, setEditing] = useState(false),
    [busy, setBusy] = useState(false)
  return (
    <View className="card">
      <Text className="section-title">搭配时参考天气</Text>
      <Text className="muted">{located ? '已设置当前位置' : city || '未设置城市，按季节搭配'}</Text>
      <View className="row">
        <Link onClick={() => setEditing(true)}>设置城市</Link>
        <Link
          onClick={async () => {
            if (busy) return
            setBusy(true)
            try {
              saveLocation(await locate())
              setLocated(true)
              void notify('已保存当前位置')
            } catch (e) {
              void notify((e as Error).message)
            } finally {
              setBusy(false)
            }
          }}
        >
          <Icon name="map-pin" />
          {busy ? '定位中…' : '使用当前位置'}
        </Link>
      </View>
      <Text className="small-muted">位置仅保存在本机，搭配只使用城市和天气。</Text>
      {editing && (
        <FormSheet
          title="天气城市"
          fields={[{ key: 'city', label: '城市', value: city, required: true, maxLength: 30 }]}
          submit="保存城市"
          onClose={() => setEditing(false)}
          onSubmit={(v) => {
            setCity(v.city)
            Taro.setStorageSync('meiwei-yuni.city', v.city)
            clearSavedLocation()
            setLocated(false)
            setEditing(false)
          }}
        />
      )}
    </View>
  )
}
