import { useEffect, useState } from 'react'
import { View, Text, Image, Button } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { Tag, NavLink, Link, Primary, FormSheet, notify } from '../components/ui'
import { day, selectedIds } from '../domain'
import type { Weather } from '../domain/recommend'
import { photoUrl } from '../services/photos'
import {
  clearSavedLocation,
  getWeather,
  getWeatherAt,
  locate,
  saveLocation,
  savedLocation,
} from '../services/weather'
import { Icon } from '../components/Icon'
import type { IconName } from '../components/Icon'
import { APP_TAGLINE } from '../brand'
import { dayGreeting, friendlyDate } from '../services/format'
import { reviewSummary } from '../services/review'
import { DishForm } from './Dishes'

export default function HomePage() {
  const p = usePlanner(),
    s = useSpace(),
    [weather, setWeather] = useState<Weather | null>(null),
    [locating, setLocating] = useState(false),
    [located, setLocated] = useState(() => !!savedLocation()),
    [adding, setAdding] = useState(false),
    [city, setCity] = useState(() => String(Taro.getStorageSync('meiwei-yuni.city') || '')),
    [cityForm, setCityForm] = useState(false),
    [weatherTick, setWeatherTick] = useState(0),
    today = day(Date.now()),
    activeMeals = s.meals
      .filter((m) => ['collecting', 'cooking'].includes(m.status))
      .sort((a, b) => {
        const rank = (date: string) => (date === today ? 0 : date > today ? 1 : 2)
        return (
          rank(a.date) - rank(b.date) ||
          (a.date < today ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date))
        )
      }),
    active = activeMeals[0],
    completed = s.meals.find((m) => m.status === 'completed' && m.date === today),
    hasDishes = s.dishes.some((d) => !d.archived),
    hasBatches = s.batches.some((b) => b.qty > 0),
    hasHistory = s.meals.some((m) => m.status === 'completed'),
    overdue = !!active && active.date < today,
    review = reviewSummary(s),
    diners = active ? s.members.filter((m) => active.diners.includes(m.id)) : [],
    expired = s.batches.filter((b) => b.qty > 0 && b.expiresOn && b.expiresOn < today),
    soon = s.batches
      .filter(
        (b) => b.qty > 0 && b.expiresOn >= today && b.expiresOn <= day(Date.now() + 3 * 86400000)
      )
      .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn))
  useEffect(() => {
    let current = true
    const saved = savedLocation()
    void (saved ? getWeatherAt(saved) : city ? getWeather(city) : Promise.resolve(null)).then(
      (w) => {
        if (current) setWeather(w)
      }
    )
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
      setLocated(true)
      setWeather(result)
      if (!result) void notify('天气暂不可用，已保存当前位置')
    } catch (e) {
      void notify((e as Error).message)
    } finally {
      setLocating(false)
    }
  }
  return (
    <View className="page-content">
      <Button className="eyebrow" onClick={() => p.go('space')}>
        {s.name}
        <Icon name="chevron-down" className="eyebrow-icon" />
      </Button>
      <Text className="page-title">{dayGreeting()}，吃点好的</Text>
      <Text className="muted brand-tagline">{APP_TAGLINE}</Text>
      <View className="row between home-weather">
        <View className="icon-text">
          <Icon name="cloud-sun" className="inline-icon" />
          <Text className="muted">
            {weather
              ? `${weather.city} · ${weather.temperature}°C`
              : located
                ? '当前位置 · 按季节推荐'
                : city
                  ? `${city} · 按季节推荐`
                  : '未设置城市 · 按季节推荐'}
          </Text>
        </View>
        <View className="row home-weather-actions">
          <Link onClick={useCurrentLocation}>
            <Icon name="map-pin" className="inline-icon" />
            {locating ? '定位中…' : located ? '更新定位' : '用定位'}
          </Link>
          <Link onClick={() => setCityForm(true)}>改城市</Link>
        </View>
      </View>
      {!hasDishes ? (
        <View className="card pale setup-card">
          <Text className="section-title">先把一道拿手菜放进来</Text>
          <Text className="muted">
            拍张照片，或者手动写下配方。有了第一道菜，就能一起点菜、用转盘和看推荐了。
          </Text>
          <Primary onClick={() => setAdding(true)}>手动录入第一道菜</Primary>
          <Link onClick={() => p.go('capture')}>
            <Icon name="camera" className="inline-icon" />
            拍照或从相册选择
          </Link>
        </View>
      ) : active ? (
        <View>
          <View className="card pale home-meal" onClick={() => p.go('meal', active.id)}>
            <View className="row between">
              <View>
                <Text className="section-title">
                  {overdue
                    ? active.name + '，日期已过'
                    : active.status === 'cooking'
                      ? active.name + '，正在做'
                      : active.name + '，等你来'}
                </Text>
                <Text className="small-muted">
                  {friendlyDate(active.date)} · {active.servings} 人份
                </Text>
              </View>
              <Tag warm={overdue || active.status === 'cooking'}>
                {overdue ? '日期已过' : active.status === 'cooking' ? '制作中' : '点菜中'}
              </Tag>
            </View>
            <View className="row">
              <View className="avatar-group">
                {diners.slice(0, 3).map((m) => (
                  <Text className="avatar" key={m.id}>
                    {m.name.slice(0, 1)}
                  </Text>
                ))}
              </View>
              <View>
                <Text className="muted">
                  {diners
                    .map((m) => m.name)
                    .slice(0, 3)
                    .join('、')}
                </Text>
                <Text className="small-muted">
                  {active.diners.length} 人参与 ·{' '}
                  {active.status === 'cooking' ? active.dishes.length : selectedIds(active).length}{' '}
                  道菜已选
                </Text>
              </View>
            </View>
          </View>
          {activeMeals.length > 1 && (
            <NavLink onClick={() => p.go('meal')}>还有 {activeMeals.length - 1} 餐在进行</NavLink>
          )}
        </View>
      ) : completed ? (
        <View className="card pale home-meal" onClick={() => p.go('complete', completed.id)}>
          <View className="row between">
            <View>
              <Text className="section-title">{completed.name}，圆满收尾</Text>
              <Text className="small-muted">
                {friendlyDate(completed.date)} · {completed.dishes.length} 道菜
              </Text>
            </View>
            <Tag>已完成</Tag>
          </View>
          <View className="row">
            <View className="avatar-group">
              {s.members.slice(0, 3).map((m) => (
                <Text className="avatar" key={m.id}>
                  {m.name.slice(0, 1)}
                </Text>
              ))}
            </View>
            <View>
              <Text className="muted">记下喜欢，下次继续</Text>
              <Text className="small-muted">这一餐已经记入用餐回忆</Text>
            </View>
          </View>
        </View>
      ) : (
        <View className="card pale home-meal" onClick={() => p.go('meal')}>
          <View className="row between">
            <View>
              <Text className="section-title">今天的第一餐，从你开始</Text>
              <Text className="small-muted">一起决定今天吃什么</Text>
            </View>
            <Icon name="chevron-right" className="inline-icon" />
          </View>
          <View className="row">
            <View className="avatar-group">
              {s.members.slice(0, 3).map((m) => (
                <Text className="avatar" key={m.id}>
                  {m.name.slice(0, 1)}
                </Text>
              ))}
            </View>
            <View>
              <Text className="muted">
                {s.members
                  .map((m) => m.name)
                  .slice(0, 3)
                  .join('、')}
              </Text>
              <Text className="small-muted">把家人叫上桌，各自选想吃的菜</Text>
            </View>
          </View>
        </View>
      )}
      {review.total > 0 && (
        <View className="card warm-card" onClick={() => p.go('review')}>
          <View className="row between">
            <Text className="section-title">有 {review.total} 项需要确认</Text>
            <Icon name="chevron-right" className="inline-icon" />
          </View>
          <Text className="muted">核对配方或家人的饮食资料，点菜和推荐才不会被挡住。</Text>
        </View>
      )}
      <View className="hero" onClick={() => p.go('recommend')}>
        <Image src={photoUrl('salad')} mode="aspectFill" className="hero-image" />
        <View className="hero-top">
          <Tag icon="sparkles">为你搭配</Tag>
        </View>
        <View className="hero-copy">
          <Text className="hero-title">把喜欢端上餐桌</Text>
          <View className="row between">
            <Text>偏好 · 库存 · 时令 · 一起吃</Text>
            <View className="hero-arrow">
              <Icon name="arrow" />
            </View>
          </View>
        </View>
      </View>
      <View className="quick-grid">
        {[
          ['capture', 'camera', '拍照录菜', '留住拿手好菜'],
          ['meal', 'people', '一起点菜', '把家人叫上桌'],
          ['wheel', 'wheel', '转盘选菜', '让好运来决定'],
        ].map(([id, icon, title, sub]) => (
          <Button
            className="quick-tile"
            key={id}
            onClick={() => p.go(id as 'capture' | 'meal' | 'wheel')}
          >
            <Icon className="quick-icon" name={icon as IconName} />
            <Text className="quick-title">{title}</Text>
            <Text className="small-muted">{sub}</Text>
          </Button>
        ))}
      </View>
      {hasBatches && (
        <View>
          <View className="row between">
            <Text className="section-title">冰箱里的小提醒</Text>
            <NavLink onClick={() => p.go('inventory')}>查看全部</NavLink>
          </View>
          <View
            className={'card ' + (expired.length || soon.length ? 'warm-card' : '')}
            onClick={() => p.go('inventory')}
          >
            <View className="row between">
              <Text className="muted">
                {expired.length
                  ? `有 ${expired.length} 项食材已经过期，记得清理。`
                  : soon.length
                    ? `${soon[0].name} ${
                        soon[0].expiresOn === today
                          ? '今天到期'
                          : friendlyDate(soon[0].expiresOn) + '前到期'
                      }${soon.length > 1 ? `，还有 ${soon.length - 1} 项临期` : ''}。`
                    : '食材日期、余量和采购，都可以在食材页管理。'}
              </Text>
              {(expired.length > 0 || soon.length > 0) && (
                <Tag warm>{expired.length ? `过期 ${expired.length}` : `临期 ${soon.length}`}</Tag>
              )}
            </View>
            {expired.length > 0 && soon.length > 0 && (
              <Text className="muted">另有 {soon.length} 项临期，优先安排一下？</Text>
            )}
          </View>
        </View>
      )}
      {hasHistory && <NavLink onClick={() => p.go('history')}>看看以前一起吃过的饭</NavLink>}
      {cityForm && (
        <FormSheet
          title="天气城市"
          description="只用城市的天气来辅助推荐，位置不会写入共享餐桌。"
          fields={[
            {
              key: 'city',
              label: '城市名称',
              value: city,
              placeholder: '如杭州、厦门或伦敦',
              required: true,
              validate: (v) => (v.trim().length <= 30 ? undefined : '城市名称不能超过 30 字'),
            },
          ]}
          submit="保存城市"
          onClose={() => setCityForm(false)}
          onSubmit={(v) => {
            clearSavedLocation()
            setLocated(false)
            setCity(v.city.trim())
            Taro.setStorageSync('meiwei-yuni.city', v.city.trim())
            setWeatherTick((value) => value + 1)
            setCityForm(false)
            void notify('天气城市已更新')
          }}
        />
      )}
      {adding && (
        <DishForm
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false)
            p.goTab('menu')
          }}
        />
      )}
    </View>
  )
}
