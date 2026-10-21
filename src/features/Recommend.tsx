import { useState, useEffect } from 'react'
import { View, Text, Image, Button, Switch } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { recommend, shortages } from '../domain/recommend'
import type { Weather } from '../domain/recommend'
import { day } from '../domain'
import { Primary, Link, NavLink, Tag, Empty, FormSheet, notify } from '../components/ui'
import { Icon } from '../components/Icon'
import { photoUrl } from '../services/photos'
import {
  clearSavedLocation,
  getWeather,
  getWeatherAt,
  locate,
  saveLocation,
  savedLocation,
} from '../services/weather'

export function RecommendPage() {
  const p = usePlanner(),
    s = useSpace(),
    [diners, setDiners] = useState(s.members.map((m) => m.id)),
    [servings, setServings] = useState(s.members.length),
    [inventoryOnly, setInventoryOnly] = useState(false),
    [light, setLight] = useState(true),
    [excludeRecent, setExcludeRecent] = useState(false),
    [minutes, setMinutes] = useState(35),
    [settings, setSettings] = useState(false),
    [weather, setWeather] = useState<Weather | null>(null),
    [locating, setLocating] = useState(false),
    [weatherTick, setWeatherTick] = useState(0),
    [city, setCity] = useState<string>(() =>
      String(Taro.getStorageSync('meiwei-yuni.city') || '杭州')
    )
  useEffect(() => {
    let current = true
    const saved = savedLocation()
    void (saved ? getWeatherAt(saved) : getWeather(city)).then((w) => {
      if (current) setWeather(w)
    })
    return () => {
      current = false
    }
  }, [city, weatherTick])
  async function useCurrentLocation() {
    if (locating) return
    setLocating(true)
    try {
      const location = await locate(),
        result = await getWeatherAt(location)
      saveLocation(location)
      setWeather(result)
      if (!result) void notify('天气暂不可用，已保存当前位置')
    } catch (e) {
      void notify((e as Error).message)
    } finally {
      setLocating(false)
    }
  }
  const rows = recommend(s, {
      diners,
      servings,
      maxMinutes: minutes,
      inventoryOnly,
      light,
      excludeRecent,
      now: Date.now(),
      weather: weather || undefined,
    }),
    missing = shortages(
      s,
      rows.map((r) => r.dish),
      servings,
      Date.now()
    )
  return (
    <View className="page-content">
      <Tag icon="sparkles">为你搭配</Tag>
      <Text className="page-title spaced-small">这一餐，刚刚好</Text>
      <Text className="muted">照顾大家的口味，也照顾冰箱里的新鲜</Text>
      <View className="filter-row">
        {s.members.map((m) => (
          <Button
            key={m.id}
            className={'filter ' + (diners.includes(m.id) ? 'selected' : '')}
            onClick={() => {
              const ids = diners.includes(m.id)
                ? diners.filter((id) => id !== m.id)
                : [...diners, m.id]
              if (ids.length) {
                setDiners(ids)
                setServings(ids.length)
              }
            }}
          >
            {m.name}
          </Button>
        ))}
      </View>
      <View className="card pale">
        <View className="row between">
          <View className="icon-text">
            <Icon name="cloud-sun" className="inline-icon" />
            <Text>
              {weather ? weather.city : city} ·{' '}
              {weather ? weather.temperature + '°C' : '天气暂不可用'}
            </Text>
          </View>
          <View className="row">
            <Link onClick={useCurrentLocation}>
              <Icon name="map-pin" className="inline-icon" />
              {locating ? '定位中…' : '定位'}
            </Link>
            <NavLink onClick={() => setSettings(true)}>调整条件</NavLink>
          </View>
        </View>
        <Text className="muted">
          {servings} 人份 · 单道 ≤ {minutes} 分钟 ·{' '}
          {weather ? '天气参考（2小时缓存）' : '继续按季节、偏好和库存推荐'}
        </Text>
      </View>
      <View className="option-grid">
        {[
          ['少油优先', light, setLight],
          ['只用库存', inventoryOnly, setInventoryOnly],
          ['排除近3天吃过', excludeRecent, setExcludeRecent],
        ].map(([label, value, set]) => (
          <View className="option" key={String(label)}>
            <Text>{String(label)}</Text>
            <Switch
              color="#345d43"
              checked={Boolean(value)}
              onChange={(e) => (set as (v: boolean) => void)(e.detail.value)}
            />
          </View>
        ))}
      </View>
      {rows.length ? (
        rows.map((r) => (
          <View
            className="card meal-dish row"
            key={r.dish.id}
            onClick={() => p.go('detail', r.dish.id)}
          >
            <Image src={photoUrl(r.dish.photo)} mode="aspectFill" className="meal-thumb" />
            <View className="meal-dish-copy">
              <Text className="item-title">{r.dish.name}</Text>
              <Text className="muted">{r.reasons.slice(0, 2).join(' · ')}</Text>
              <Tag warm={r.reasons.some((x) => x.includes('临期'))}>{r.dish.category}</Tag>
            </View>
          </View>
        ))
      ) : (
        <Empty
          title="没有满足条件的菜品"
          description="保持禁忌约束，试试放宽库存或时间条件，或先补充已核对的配方。"
          action={{ label: '去共享菜单', onClick: () => p.go('menu') }}
        />
      )}
      {rows.length > 0 && (
        <View>
          <View className="card warm-card">
            <Text className="item-title">{missing.length ? '还需采购' : '现有库存足够'}</Text>
            <Text className="muted">
              {missing.map((i) => i.name + ' ' + i.qty + ' ' + i.unit).join('、') ||
                '按当前登记的库存与标准配方计算'}
            </Text>
          </View>
          <Text className="local-note">
            规则推荐，可解释且不依赖大模型。按顺序制作约{' '}
            {rows.reduce((n, r) => n + r.dish.minutes, 0)}{' '}
            分钟；实际可用时间取决于并行操作。饮食标签不代表医疗建议。天气数据：Open-Meteo。
          </Text>
          <Primary
            disabled={p.busy}
            onClick={async () => {
              const id = await p.run('meal.create', {
                name: '晚餐',
                date: day(Date.now()),
                diners,
                servings,
                dishIds: rows.map((r) => r.dish.id),
              })
              p.go('meal', String(id))
            }}
          >
            <Icon name="utensils-white" className="button-icon" />
            用这份搭配发起晚餐
          </Primary>
        </View>
      )}
      {settings && (
        <FormSheet
          title="调整搭配条件"
          fields={[
            {
              key: 'city',
              label: '城市名称，如杭州、厦门或伦敦',
              value: city,
              required: true,
            },
            {
              key: 'servings',
              label: '准备几人份',
              value: String(servings),
              type: 'digit',
              required: true,
            },
            {
              key: 'minutes',
              label: '单道菜最长时间（分钟）',
              value: String(minutes),
              type: 'number',
              required: true,
            },
          ]}
          submit="更新推荐"
          onClose={() => setSettings(false)}
          onSubmit={(v) => {
            if (!v.city.trim() || v.city.length > 30)
              throw new Error('请填写不超过 30 字的城市名称')
            if (
              !(
                Number(v.servings) > 0 &&
                Number(v.servings) <= 20 &&
                Number(v.minutes) > 0 &&
                Number(v.minutes) <= 300
              )
            )
              throw new Error('份数需为 1–20，时间需为 1–300 分钟')
            clearSavedLocation()
            setCity(v.city)
            Taro.setStorageSync('meiwei-yuni.city', v.city)
            setWeatherTick((value) => value + 1)
            setServings(Number(v.servings))
            setMinutes(Number(v.minutes))
            setSettings(false)
          }}
        />
      )}
    </View>
  )
}
