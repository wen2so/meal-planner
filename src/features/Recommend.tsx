import { rangeInputError } from '../domain/validation'
import { useState, useEffect } from 'react'
import { useScopedState } from '../services/useScopedState'

import { View, Text, Image, Button, Switch } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { recommend, shortages } from '../domain/recommend'
import type { Weather } from '../domain/recommend'
import { day, selectedIds } from '../domain'
import { memberConstraints } from '../domain/foods'
import { Primary, Link, NavLink, Tag, Empty, FormSheet, notify } from '../components/ui'
import { Icon } from '../components/Icon'
import { MealReviewCard } from '../components/MealReviewCard'
import { photoUrl } from '../services/photos'
import { friendlyDate, mealSlot } from '../services/format'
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
    [diners, setDiners] = useScopedState(
      'recommend-diners',
      s.members.map((m) => m.id)
    ),
    [servings, setServings] = useScopedState('recommend-servings', s.members.length),
    [inventoryOnly, setInventoryOnly] = useScopedState('recommend-stock', false),
    [light, setLight] = useScopedState('recommend-light', true),
    [excludeRecent, setExcludeRecent] = useState(false),
    [minutes, setMinutes] = useScopedState('recommend-minutes', 35),
    [settings, setSettings] = useState(false),
    [weather, setWeather] = useState<Weather | null>(null),
    [locating, setLocating] = useState(false),
    [weatherTick, setWeatherTick] = useState(0),
    [excludeIds, setExcludeIds] = useState<string[]>([]),
    [servingsTouched, setServingsTouched] = useState(false),
    [target, setTarget] = useState(''),
    [city, setCity] = useState<string>(() => String(Taro.getStorageSync('meiwei-yuni.city') || ''))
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
  useEffect(() => {
    if (
      target &&
      target !== 'new' &&
      !s.meals.some((m) => m.id === target && m.status === 'collecting')
    )
      setTarget('')
  }, [target, s.meals])
  useEffect(() => {
    if (!diners.some((id) => !s.members.some((m) => m.id === id))) return
    const next = diners.filter((id) => s.members.some((m) => m.id === id)),
      safe = next.length ? next : s.members.slice(0, 1).map((m) => m.id)
    setDiners(safe)
    setServings(safe.length)
    setExcludeIds([])
  }, [diners, s.members])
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
  const activeMeals = s.meals.filter((m) => m.status === 'collecting'),
    defaultTarget = activeMeals.find((m) => m.diners.includes(p.session.actorId))?.id || 'new',
    targetId = target || defaultTarget,
    targetMeal = activeMeals.find((m) => m.id === targetId),
    targetIsNew = !targetMeal,
    targetAllowsActor = !targetMeal || targetMeal.diners.includes(p.session.actorId),
    validDiners = diners.filter((id) => s.members.some((m) => m.id === id)),
    effectiveDiners = targetMeal
      ? targetMeal.diners
      : validDiners.length
        ? validDiners
        : s.members.slice(0, 1).map((m) => m.id),
    dinerList = s.members.filter((m) => effectiveDiners.includes(m.id)),
    hasBans = dinerList.some((m) => memberConstraints(m).length > 0),
    options = {
      diners: effectiveDiners,
      servings: targetMeal?.servings || servings,
      existingDishIds: targetMeal ? selectedIds(targetMeal) : [],
      maxMinutes: minutes,
      inventoryOnly,
      light,
      excludeRecent,
      now: Date.now(),
      weather: weather || undefined,
      excludeIds,
    },
    rows = recommend(s, options),
    missing = shortages(
      s,
      rows.map((r) => r.dish),
      targetMeal?.servings || servings,
      Date.now()
    )
  function toggleDiner(id: string) {
    if (targetMeal) {
      void notify('当餐成员以目标餐次为准')
      return
    }
    const ids = effectiveDiners.includes(id)
      ? effectiveDiners.filter((x) => x !== id)
      : [...effectiveDiners, id]
    if (!ids.length) {
      void notify('至少保留一位就餐成员')
      return
    }
    setDiners(ids)
    if (!servingsTouched) setServings(ids.length)
    setExcludeIds([])
  }
  function refreshBatch() {
    const current = rows.map((r) => r.dish.id),
      next = recommend(s, { ...options, excludeIds: [...excludeIds, ...current] })
    if (!next.length) {
      if (excludeIds.length) {
        setExcludeIds([])
        void notify('已经看完全部搭配，从头再来')
      } else void notify('暂时没有更多可替换的菜了')
      return
    }
    setExcludeIds([...excludeIds, ...current])
  }
  function swapDish(id: string) {
    const nextExclude = [...excludeIds, id],
      next = recommend(s, { ...options, excludeIds: nextExclude })
    if (!next.length) {
      void notify('暂时没有更多可替换的菜了')
      return
    }
    setExcludeIds(nextExclude)
  }
  async function addToMeal() {
    const dishIds = rows.map((r) => r.dish.id)
    if (targetMeal) {
      if (!targetMeal.diners.includes(p.session.actorId)) {
        void notify('你不在这一餐的就餐成员里，请选择“新的一餐”')
        return
      }
      await p.run(
        'meal.chooseMany',
        { mealId: targetMeal.id, dishIds },
        `已加入「${targetMeal.name}」`
      )
      p.go('meal', targetMeal.id)
      return
    }
    const id = await p.run(
      'meal.create',
      {
        name: mealSlot(),
        date: day(Date.now()),
        diners: effectiveDiners,
        servings,
        dishIds,
      },
      '已发起新的一餐'
    )
    p.go('meal', String(id))
  }
  return (
    <View className="page-content">
      <Tag icon="sparkles">为你搭配</Tag>
      <Text className="page-title spaced-small">这一餐，刚刚好</Text>
      <Text className="muted">照顾大家的口味，也照顾冰箱里的新鲜</Text>
      {activeMeals.length > 0 && (
        <View className="card pale">
          <Text className="item-title">加入哪一餐？</Text>
          <Text className="muted spaced-small">已有进行中的餐次，可以直接把你的搭配加进去。</Text>
          <View className="filter-row">
            {activeMeals.map((m) => (
              <Button
                key={m.id}
                className={'filter ' + (targetId === m.id ? 'selected' : '')}
                onClick={() => setTarget(m.id)}
              >
                {friendlyDate(m.date)} {m.name}
              </Button>
            ))}
            <Button
              className={'filter ' + (targetIsNew ? 'selected' : '')}
              onClick={() => setTarget('new')}
            >
              新的一餐
            </Button>
          </View>
          {!targetAllowsActor && (
            <Text className="warning-text">你不在这一餐的就餐成员里，请选择“新的一餐”。</Text>
          )}
          {targetMeal &&
            targetAllowsActor &&
            targetMeal.diners.slice().sort().join(',') !==
              effectiveDiners.slice().sort().join(',') && (
              <Text className="warning-text">
                这一餐的就餐成员与当前筛选不同，加入时仍会按这餐的禁忌检查。
              </Text>
            )}
        </View>
      )}
      <View className="filter-row">
        {s.members.map((m) => (
          <Button
            key={m.id}
            className={'filter ' + (effectiveDiners.includes(m.id) ? 'selected' : '')}
            disabled={!!targetMeal}
            onClick={() => toggleDiner(m.id)}
          >
            {effectiveDiners.includes(m.id) && <Icon name="check-white" className="inline-icon" />}
            {m.name}
          </Button>
        ))}
      </View>
      {targetMeal && (
        <Text className="small-muted">就餐成员以目标餐次为准，可在上方切换餐次。</Text>
      )}
      <View className="card pale">
        <View className="row between weather-row">
          <View className="icon-text">
            <Icon name="cloud-sun" className="inline-icon" />
            <Text>
              {weather
                ? `${weather.city} · ${weather.temperature}°C`
                : city
                  ? `${city} · 天气暂不可用`
                  : '未设置城市 · 按季节推荐'}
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
          {targetMeal?.servings || servings} 人份 · 单道 ≤ {minutes} 分钟 ·{' '}
          {hasBans ? '已避开家人的明确禁忌' : '按口味、季节和库存搭配'}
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
      <View className="row between">
        <Text className="section-title">这一餐的搭配</Text>
        <View className="row">
          {excludeIds.length > 0 && (
            <Text className="small-muted">已排除 {excludeIds.length} 道</Text>
          )}
          {excludeIds.length > 0 && (
            <Button className="link-button" onClick={() => setExcludeIds([])}>
              恢复推荐
            </Button>
          )}
          <Button className="link-button" onClick={refreshBatch}>
            <Icon name="refresh-cw" className="inline-icon" />
            换一批
          </Button>
        </View>
      </View>
      {rows.length ? (
        rows.map((r) => (
          <View className="card meal-dish row" key={r.dish.id}>
            <View className="meal-thumb-wrap">
              <Image
                src={photoUrl(r.dish.photo)}
                mode="aspectFill"
                className="meal-thumb"
                onClick={() => p.go('detail', r.dish.id)}
              />
              {!r.dish.photo && <Text className="meal-thumb-note">示意图</Text>}
            </View>
            <View className="meal-dish-copy" onClick={() => p.go('detail', r.dish.id)}>
              <Text className="item-title">{r.dish.name}</Text>
              <Text className="muted">{r.reasons.slice(0, 2).join(' · ')}</Text>
              <Tag warm={r.reasons.some((x) => x.includes('临期'))}>
                {r.role || r.dish.category}
              </Tag>
            </View>
            <Button className="link-button" onClick={() => swapDish(r.dish.id)}>
              换一道
            </Button>
          </View>
        ))
      ) : (
        <Empty
          icon={excludeIds.length ? 'refresh-cw' : 'sparkles'}
          title={excludeIds.length ? '这一轮都换完了' : '没有满足条件的菜品'}
          description={
            excludeIds.length
              ? '恢复推荐，或者放宽库存、时间条件再试试。'
              : '保持禁忌约束，试试放宽库存或时间条件，或先补充已核对的配方。'
          }
          action={
            excludeIds.length
              ? { label: '恢复推荐', onClick: () => setExcludeIds([]) }
              : { label: '去共享菜单', onClick: () => p.goTab('menu') }
          }
        />
      )}
      {!rows.length && (
        <View className="center">
          <Link onClick={() => setSettings(true)}>调整推荐条件</Link>
        </View>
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
            这几道菜依次做大约需要 {rows.reduce((n, r) => n + r.dish.minutes, 0)}{' '}
            分钟；同时开火可以更快。饮食标签仅作参考，特殊饮食请以医生建议为准。
          </Text>
          <Primary disabled={p.busy || !targetAllowsActor} onClick={() => void addToMeal()}>
            <Icon name="utensils-white" className="button-icon" />
            {targetMeal
              ? `加入「${targetMeal.name}」`
              : activeMeals.length
                ? `另发起一餐（${mealSlot()}）`
                : `用这份搭配发起${mealSlot()}`}
          </Primary>
        </View>
      )}
      {!!rows.length && (
        <MealReviewCard
          input={{
            ...(targetMeal
              ? { mealId: targetMeal.id, revision: targetMeal.revision }
              : { diners: effectiveDiners, servings }),
            dishIds: rows.map((r) => r.dish.id),
          }}
        />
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
              validate: (v) => (v.trim().length <= 30 ? undefined : '城市名称不能超过 30 字'),
            },
            {
              key: 'servings',
              label: '准备几人份',
              value: String(servings),
              type: 'digit',
              required: true,
              validate: (v) => rangeInputError(v, 'servings'),
              help: '默认与就餐人数一致，可以改成含留饭的份数。',
            },
            {
              key: 'minutes',
              label: '单道菜最长时间（分钟）',
              value: String(minutes),
              type: 'number',
              required: true,
              validate: (v) => rangeInputError(v, 'minutes'),
            },
          ]}
          submit="更新推荐"
          onClose={() => setSettings(false)}
          onSubmit={(v) => {
            clearSavedLocation()
            setCity(v.city.trim())
            Taro.setStorageSync('meiwei-yuni.city', v.city.trim())
            setWeatherTick((value) => value + 1)
            setServings(Number(v.servings))
            setServingsTouched(true)
            setMinutes(Number(v.minutes))
            setExcludeIds([])
            setSettings(false)
            void notify('搭配条件已更新')
          }}
        />
      )}
    </View>
  )
}
