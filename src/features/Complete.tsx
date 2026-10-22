import { useState } from 'react'
import { useScopedState } from '../services/useScopedState'
import { MealReviewCard } from '../components/MealReviewCard'
import { View, Text, Button, Image, Switch } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { Primary, Link, NavLink, FormSheet, Empty, Tag, confirm } from '../components/ui'
import { Icon } from '../components/Icon'
import { canManageMeal } from '../domain'
import type { Ingredient } from '../domain'
import { requirements } from '../domain/recommend'
import { photoUrl } from '../services/photos'
import { dateWithWeek, monthLabel } from '../services/format'

export function CompletePage() {
  const p = usePlanner(),
    s = useSpace(),
    m = s.meals.find((m) => m.id === p.mealId) || s.meals.find((m) => m.status === 'cooking'),
    [rating, setRating, clearRating] = useScopedState('rating:' + m?.id, ''),
    [editing, setEditing] = useState<Ingredient | null>(null),
    [actual, setActual, clearActual, changedMeal] = useScopedState<Record<string, number>>(
      'actual:' + m?.id,
      {},
      m?.revision
    ),
    [skipStock, setSkipStock, clearMode] = useScopedState('skipStock:' + m?.id, false),
    [error, setError] = useState('')
  if (!m)
    return (
      <Empty
        icon="utensils"
        title="先选好这一餐，再一起享用"
        action={{ label: '去一起点菜', onClick: () => p.go('meal') }}
      />
    )
  if (m.status === 'collecting')
    return (
      <Empty
        icon="info"
        title="先确认今晚菜单"
        description="确认菜单、实际做完后，再核对消耗。"
        action={{ label: '回到一起点菜', onClick: () => p.go('meal', m.id) }}
      />
    )
  const done = m.status === 'completed',
    base = done ? m.consumed || [] : requirements(m.dishes, m.servings),
    key = (i: Ingredient) => i.name + '|' + i.unit,
    allowed = canManageMeal(s, p.session.actorId, m)
  async function complete() {
    if (!m) return
    const consumed = skipStock ? [] : base.map((i) => ({ ...i, qty: actual[key(i)] ?? i.qty }))
    const deduct = consumed.filter((i) => i.qty > 0).length
    if (
      !(await confirm(
        '完成这一餐',
        skipStock || !deduct
          ? '只记录这次用餐，不会扣减库存。完成后不能重复记录。'
          : `将扣减 ${deduct} 项食材的库存，完成后不能重复记录。`
      ))
    )
      return
    try {
      await p.run(
        'meal.complete',
        {
          mealId: m.id,
          revision: m.revision,
          feedback: rating,
          consumed,
        },
        '这一餐已记录'
      )
      setError('')
      clearActual()
      clearRating()
      clearMode()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <View className="page-content">
      {changedMeal && !done && (
        <View className="card">
          <Text className="warning-text">菜单已变化，请核对保留的消耗数量。</Text>
          <Link onClick={clearActual}>按当前菜单重新填写</Link>
        </View>
      )}
      <View className="completion-hero">
        <View className="completion-symbol">
          <Icon name={done ? 'circle-check' : 'chef-hat'} />
        </View>
        <Text className="page-title">{done ? '这一餐，记下来了' : '这一餐，收个尾'}</Text>
        <Text className="muted">
          {dateWithWeek(m.date)} {m.name} · {m.servings} 人份 · {m.dishes.length} 道菜
        </Text>
      </View>
      <View className="row between">
        <Text className="section-title">{done ? '这次的实际消耗' : '核对实际消耗'}</Text>
        <Tag>{done ? (m.consumed?.length ? '已记录' : '未扣库存') : '做完后确认'}</Tag>
      </View>
      <View className="card">
        {base.map((i) => (
          <View className="ingredient-row" key={key(i)}>
            <Text>{i.name}</Text>
            {done ? (
              <Text>
                {i.qty} {i.unit}
              </Text>
            ) : (
              <Link onClick={() => setEditing(i)}>
                <Icon name="pencil" className="inline-icon" />
                {actual[key(i)] ?? i.qty} {i.unit}
              </Link>
            )}
          </View>
        ))}
        {!base.length && <Text className="muted">本次没有登记库存消耗。</Text>}
      </View>
      <Text className="warning-text">
        {done
          ? m.consumed?.length
            ? '已更新库存，再次确认不会重复扣减。'
            : '这次没有扣减库存，记录会保留。'
          : '确认实际消耗后才会扣减库存；填 0 表示未使用该食材。'}
      </Text>
      {done ? (
        <View className="card pale">
          <Text className="item-title">这一餐的反馈</Text>
          <Text className="muted spaced-small">{m.feedback || '没有留下评价'}</Text>
        </View>
      ) : (
        <View>
          <Text className="section-title spaced">这一餐，合不合心意？</Text>
          <View className="rating-row">
            {['很喜欢', '还不错', '想换口味'].map((r) => (
              <Button
                key={r}
                className={'rating-button ' + (rating === r ? 'selected' : '')}
                onClick={() => setRating(r)}
              >
                <Icon
                  name={r === '很喜欢' ? 'heart' : r === '还不错' ? 'smile' : 'rotate-ccw'}
                  className="inline-icon"
                />
                {r}
              </Button>
            ))}
          </View>
          <View className="card">
            <View className="switch-row">
              <View>
                <Text className="item-title">只记录这一餐</Text>
                <Text className="muted">
                  不扣减库存，适合还没整理冰箱的时候。之后仍可在食材页盘点。
                </Text>
              </View>
              <Switch
                color="#345d43"
                checked={skipStock}
                onChange={(e) => setSkipStock(e.detail.value)}
              />
            </View>
          </View>
        </View>
      )}
      {done && <MealReviewCard input={{ mealId: m.id, revision: m.revision }} />}
      {error && (
        <View className="card warm-card">
          <Text className="warning-text">{error}</Text>
          <Link onClick={() => p.go('shopping', m.id)}>
            <Icon name="shopping-basket" className="inline-icon" />
            登记实际采购，再回来确认
          </Link>
        </View>
      )}
      {done ? (
        <Primary onClick={() => p.goTab('home')}>返回今天，下次再一起吃</Primary>
      ) : allowed ? (
        <Primary disabled={p.busy} onClick={() => void complete()}>
          <Icon name="check-white" className="button-icon" />
          {skipStock ? '只记录，完成这一餐' : '确认消耗，完成这一餐'}
        </Primary>
      ) : (
        <Text className="local-note">请由发起人或管理员确认实际消耗。</Text>
      )}
      <NavLink onClick={() => p.go('meal', m.id)}>回到这次用餐活动</NavLink>
      {editing && (
        <FormSheet
          title={'实际用了多少 · ' + editing.name}
          description={'当前配方单位为 ' + editing.unit + '。只修改实际用量，暂不扣减库存。'}
          fields={[
            {
              key: 'qty',
              label: '实际用量（可为 0）',
              value: String(actual[key(editing)] ?? editing.qty),
              type: 'digit',
              required: true,
              validate: (v) =>
                Number(v) >= 0 && Number(v) <= 100000 ? undefined : '实际用量须为 0–100000',
            },
          ]}
          submit="保存实际用量"
          onClose={() => setEditing(null)}
          onSubmit={(v) => {
            setActual({ ...actual, [key(editing)]: Number(v.qty) })
            setEditing(null)
          }}
        />
      )}
    </View>
  )
}
export function HistoryPage() {
  const p = usePlanner(),
    s = useSpace(),
    meals = s.meals
      .filter((m) => m.status === 'completed')
      .sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0) || b.date.localeCompare(a.date)),
    groups = meals.reduce<Record<string, typeof meals>>((all, m) => {
      const month = m.date.slice(0, 7)
      ;(all[month] ||= []).push(m)
      return all
    }, {})
  return (
    <View className="page-content">
      <Text className="page-title">一起吃过的日子</Text>
      <Text className="muted">菜名和配方保留当时的版本，回忆不会被后来的编辑覆盖。</Text>
      {meals.length ? (
        Object.entries(groups).map(([month, items]) => (
          <View key={month}>
            <Text className="history-month">{monthLabel(month)}</Text>
            {items.map((m) => (
              <View className="card history-card" key={m.id} onClick={() => p.go('complete', m.id)}>
                <View className="row between">
                  <Text className="section-title">
                    {dateWithWeek(m.date)} · {m.name}
                  </Text>
                  <Tag>{m.servings} 人份</Tag>
                </View>
                <View className="history-photos">
                  {m.dishes.slice(0, 3).map((d) => (
                    <View className="history-photo-wrap" key={d.id}>
                      <Image src={photoUrl(d.photo)} mode="aspectFill" />
                      {!d.photo && <Text className="meal-thumb-note">示意图</Text>}
                    </View>
                  ))}
                </View>
                <Text className="muted">
                  {m.dishes
                    .slice(0, 3)
                    .map((d) => d.name)
                    .join('、')}
                  {m.dishes.length > 3 ? ` 等 ${m.dishes.length} 道` : ''}
                </Text>
                <View className="warning-text icon-text">
                  <Icon name={m.feedback ? 'heart-filled' : 'heart'} className="inline-icon" />
                  <Text>{m.feedback || '没有留下评价'}</Text>
                </View>
              </View>
            ))}
          </View>
        ))
      ) : (
        <Empty
          icon="history"
          title="第一份用餐回忆，等你记录"
          action={{ label: '发起一餐', onClick: () => p.go('meal') }}
        />
      )}
    </View>
  )
}
