import { useState } from 'react'
import { View, Text, Button, Input, Picker } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { useScopedState } from '../services/useScopedState'
import { mealDishes, day } from '../domain'
import { requirements, shortages, ingredientKey } from '../domain/recommend'
import { Primary, Link, Empty, notify, ErrorBanner } from '../components/ui'
import { Icon } from '../components/Icon'
import { STORAGE_PLACES } from '../services/constants'
import { friendlyDate } from '../services/format'
import { newId } from '../services/ids'
export function ShoppingPage() {
  const p = usePlanner(),
    s = useSpace(),
    m = s.meals.find((m) => m.id === p.mealId)
  const [selected, setSelected] = useScopedState<string[]>('purchase-picked:' + m?.id, [])
  const [amounts, setAmounts] = useScopedState<Record<string, string>>(
    'purchase-amounts:' + m?.id,
    {}
  )
  const [place, setPlace] = useScopedState('purchase-place:' + m?.id, '冷藏'),
    [date, setDate] = useScopedState('purchase-date:' + m?.id, '')
  const [details, setDetails] = useScopedState<Record<string, { place: string; date: string }>>(
    'purchase-details:' + m?.id,
    {}
  )
  const [nonce, setNonce] = useScopedState('purchase-request:' + m?.id, newId)
  const [error, setError] = useState(''),
    [showHave, setShowHave] = useState(false),
    [saved, setSaved] = useState(false),
    [detailKey, setDetailKey] = useState('')
  if (!m)
    return (
      <Empty title="先确定哪一餐" action={{ label: '返回今天', onClick: () => p.goTab('home') }} />
    )
  if (!['collecting', 'cooking'].includes(m.status))
    return (
      <Empty
        title="这次用餐已经结束"
        action={{ label: '查看记录', onClick: () => p.go('complete', m.id) }}
      />
    )
  const dishes = mealDishes(s, m),
    missing = shortages(s, dishes, m.servings, Date.now()),
    needed = requirements(dishes, m.servings)
  const picked = missing.filter((i) => selected.includes(ingredientKey(i)))
  function toggle(key: string) {
    setSelected(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key])
    setNonce(newId())
    setSaved(false)
  }
  async function save() {
    const items = picked.map((i) => ({
      ...i,
      qty: Number(amounts[ingredientKey(i)] ?? i.qty),
      place: details[ingredientKey(i)]?.place || place,
      expiresOn: details[ingredientKey(i)]?.date ?? date,
    }))
    const bad = items.findIndex((i) => !Number.isFinite(i.qty) || i.qty <= 0 || i.qty > 100000)
    if (bad >= 0) {
      const index = missing.findIndex((i) => ingredientKey(i) === ingredientKey(items[bad]))
      setError(`第 ${index + 1} 项 ${items[bad].name}：数量需为 1–100000`)
      return
    }
    try {
      await p.run(
        'purchase.confirm',
        { mealId: m!.id, inventoryRevision: s.inventoryRevision || 0, requestId: nonce, items },
        `已入库 ${items.length} 项`
      )
      setSelected([])
      setNonce(newId())
      setError('')
      setSaved(true)
      setDetailKey('')
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <View className="page-content has-sticky-actions">
      <Text className="page-title">买齐这一餐</Text>
      <Text className="muted">
        {friendlyDate(m.date)} · {m.name} · {m.servings} 人份
      </Text>
      <View className="purchase-summary">
        <Text className="section-title">
          {missing.length ? `还差 ${missing.length} 样食材` : '登记的食材已备齐'}
        </Text>
        <Text className="small-muted">勾选实际买到的，数量可直接改；过期食材未计入可用量。</Text>
      </View>
      {!!missing.length && (
        <View className="row between">
          <Link
            onClick={() => {
              setSelected(picked.length === missing.length ? [] : missing.map(ingredientKey))
              setNonce(newId())
              setSaved(false)
            }}
          >
            {picked.length === missing.length ? '取消全选' : '全选已购'}
          </Link>
          <View className="bulk-toolbar">
            <Picker
              mode="selector"
              range={STORAGE_PLACES}
              value={STORAGE_PLACES.indexOf(place)}
              onChange={(e) => {
                setPlace(STORAGE_PLACES[Number(e.detail.value)])
                setNonce(newId())
              }}
            >
              <View className="bulk-control">
                默认 {place}
                <Icon name="chevron-down" />
              </View>
            </Picker>
            <Picker
              mode="date"
              value={date || day(Date.now())}
              onChange={(e) => {
                setDate(String(e.detail.value))
                setNonce(newId())
              }}
            >
              <View className="bulk-control">
                {date || '统一保质期'}
                <Icon name="calendar-days" />
              </View>
            </Picker>
            {date && <Link onClick={() => setDate('')}>清除统一保质期</Link>}
          </View>
        </View>
      )}
      {missing.map((i) => {
        const key = ingredientKey(i)
        return (
          <View className={'purchase-item ' + (selected.includes(key) ? 'picked' : '')} key={key}>
            <View className="row">
              <Button
                className={'check-square ' + (selected.includes(key) ? 'checked' : '')}
                onClick={() => toggle(key)}
                aria-label="勾选实际已购"
              >
                <Icon name={selected.includes(key) ? 'check-white' : 'check'} />
              </Button>
              <View className="stock-copy">
                <Text className="item-title">{i.name}</Text>
                <Text className="small-muted">
                  按配方缺 {i.qty} {i.unit}
                </Text>
              </View>
              <Input
                className="inline-amount"
                type="digit"
                cursorSpacing={24}
                adjustPosition
                value={amounts[key] ?? String(i.qty)}
                onInput={(e) => {
                  setAmounts({ ...amounts, [key]: e.detail.value })
                  setNonce(newId())
                }}
              />
              <Text>{i.unit}</Text>
            </View>
            {selected.includes(key) && (
              <Link onClick={() => setDetailKey(detailKey === key ? '' : key)}>
                {detailKey === key ? '收起单独设置' : '单独设置'}
              </Link>
            )}
            {selected.includes(key) && detailKey === key && (
              <View className="purchase-item-details">
                <Picker
                  mode="selector"
                  range={STORAGE_PLACES}
                  value={STORAGE_PLACES.indexOf(details[key]?.place || place)}
                  onChange={(e) => {
                    setDetails({
                      ...details,
                      [key]: {
                        place: STORAGE_PLACES[Number(e.detail.value)],
                        date: details[key]?.date ?? date,
                      },
                    })
                    setNonce(newId())
                  }}
                >
                  <View className="bulk-control">
                    {details[key]?.place || place}
                    <Icon name="chevron-down" />
                  </View>
                </Picker>
                <Picker
                  mode="date"
                  value={details[key]?.date || date || day(Date.now())}
                  onChange={(e) => {
                    setDetails({
                      ...details,
                      [key]: { place: details[key]?.place || place, date: String(e.detail.value) },
                    })
                    setNonce(newId())
                  }}
                >
                  <View className="bulk-control">
                    {details[key]?.date || date || '日期未知'}
                    <Icon name="calendar-days" />
                  </View>
                </Picker>
                <Link
                  onClick={() => {
                    setDetails({
                      ...details,
                      [key]: { place: details[key]?.place || place, date: '' },
                    })
                    setNonce(newId())
                  }}
                >
                  清除日期
                </Link>
              </View>
            )}
          </View>
        )
      })}
      <ErrorBanner message={error} actionLabel="重试" onAction={() => void save()} />
      {picked.length > 40 && <Text className="field-error">每次最多入库 40 项，请分批保存。</Text>}
      {!!missing.length && (
        <Link onClick={() => p.go('cooking', m.id)}>食材已经有了，不登记采购，先做饭</Link>
      )}
      <Link onClick={() => p.go('capture', undefined, { kind: 'stock' })}>
        还有其他采购，批量整理入库
      </Link>
      <Link onClick={() => setShowHave(!showHave)}>{showHave ? '收起' : '查看'}家里已有的食材</Link>
      {showHave && (
        <View className="card">
          {needed
            .filter((i) => !missing.some((v) => ingredientKey(v) === ingredientKey(i)))
            .map((i) => (
              <View className="ingredient-row" key={ingredientKey(i)}>
                <Text>{i.name}</Text>
                <Text>
                  {i.qty} {i.unit}
                </Text>
              </View>
            ))}
        </View>
      )}
      <Link onClick={() => p.goBackTo('meal')}>返回这一餐</Link>
      <View className="sticky-actions">
        {saved && (
          <Text className="muted">
            {missing.length ? `已入库，还差 ${missing.length} 样食材` : '食材已备齐，可以开火了'}
          </Text>
        )}
        {saved ? (
          missing.length ? (
            <Primary
              onClick={() => {
                setSaved(false)
                void Taro.pageScrollTo({ scrollTop: 0 }).catch(() => {})
              }}
            >
              还差 {missing.length} 样，继续买
            </Primary>
          ) : (
            <Primary onClick={() => p.go('cooking', m.id)}>食材齐了，去做饭</Primary>
          )
        ) : missing.length ? (
          <Primary
            disabled={p.busy || !picked.length || picked.length > 40}
            onClick={() => void save()}
          >
            确认已购并入库（{picked.length} 项）
          </Primary>
        ) : (
          <Primary onClick={() => p.go('cooking', m.id)}>开始做饭</Primary>
        )}
      </View>
    </View>
  )
}
