import { useState } from 'react'
import { View, Text, Button, Image, Input } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useScopedState } from '../services/useScopedState'
import { usePlanner, useSpace } from '../services/context'
import { MealReviewCard } from '../components/MealReviewCard'
import { Primary, Link, NavLink, Empty, Tag, confirm, notify, ErrorBanner } from '../components/ui'
import { Icon } from '../components/Icon'
import { canManageMeal } from '../domain'
import { requirements, available, ingredientKey } from '../domain/recommend'
import { photoUrl } from '../services/photos'
import { dateWithWeek, monthLabel } from '../services/format'
import { usePageTitle } from '../services/pageTitle'
import { FoodMotion } from '../components/FoodMotion'
export function CompletePage() {
  const p = usePlanner(),
    s = useSpace(),
    m = s.meals.find((m) => m.id === p.mealId)
  const [actual, setActual, clearActual, stale] = useScopedState<Record<string, string>>(
    'actual:' + m?.id,
    {},
    m?.revision
  )
  const [rating, setRating, clearRating] = useScopedState('rating:' + m?.id, '')
  const [skip, setSkip, clearSkip] = useScopedState('skipStock:' + m?.id, false)
  const [expanded, setExpanded] = useState(false),
    [error, setError] = useState('')
  usePageTitle(m?.status === 'completed' ? '用餐记录' : '完成用餐')
  if (!m || !['cooking', 'completed'].includes(m.status))
    return (
      <Empty
        title="先确认这餐菜单"
        action={{ label: '返回这一餐', onClick: () => p.go('meal', m?.id) }}
      />
    )
  const done = m.status === 'completed',
    base = done ? m.consumed || [] : requirements(m.dishes, m.servings),
    stock = available(s, Date.now())
  const closers = s.members
    .filter((member) => member.role !== 'member' || member.id === m.creatorId)
    .map((member) => member.name)
  const closerNames = closers.join('、') || '发起人或管理员'
  function remind() {
    if (!m) return
    const message = `${dateWithWeek(m.date)} 的「${m.name}」做完啦，记得核对用量、把这一餐记下来～`
    void Taro.setClipboardData({ data: message }).then(() => notify('提醒语已复制，粘贴给家人即可'))
  }
  const currentAmount = (i: (typeof base)[number]) =>
    actual[ingredientKey(i)] === undefined ? i.qty : Number(actual[ingredientKey(i)])
  const insufficient =
    !done && !skip ? base.filter((i) => currentAmount(i) > (stock.get(ingredientKey(i)) || 0)) : []
  async function complete() {
    if (!m) return
    const consumed = skip ? [] : base.map((i) => ({ ...i, qty: currentAmount(i) }))
    if (
      consumed.some(
        (i) =>
          !Number.isFinite(i.qty) || i.qty < 0 || i.qty > 100000 || actual[ingredientKey(i)] === ''
      )
    ) {
      setError('请核对实际用量，未使用的食材填 0')
      setExpanded(true)
      return
    }
    try {
      await p.run(
        'meal.complete',
        {
          mealId: m.id,
          revision: m.revision,
          inventoryRevision: s.inventoryRevision || 0,
          consumed,
          feedback: rating,
        },
        '这一餐已记录'
      )
      clearActual()
      clearRating()
      clearSkip()
      setError('')
    } catch (e) {
      setError((e as Error).message)
      setExpanded(true)
    }
  }
  return (
    <View className="page-content has-sticky-actions">
      <View className="completion-heading">
        {done ? <FoodMotion kind="success" /> : <Icon name="utensils" />}
        <Text className="page-title">{done ? '这一餐，记下来了' : '做完了，记个账'}</Text>
        <Text className="muted">
          {dateWithWeek(m.date)} · {m.name} · {m.servings} 人份
        </Text>
      </View>
      <View className="confirmed-menu">
        {m.dishes.map((d) => (
          <Button
            className="menu-summary-row"
            key={d.id}
            onClick={() => p.go('detail', d.id, { origin: 'meal', mealId: m.id })}
          >
            <Text>{d.name}</Text>
            <Icon name="chevron-right" />
          </Button>
        ))}
      </View>
      <View className="consumption-summary">
        <Text className="section-title">
          {done
            ? m.consumed?.length
              ? '已记下实际用量'
              : '本次未扣库存'
            : skip
              ? '只记录这次用餐'
              : `核对 ${base.length} 项食材用量`}
        </Text>
        <Text className="muted">
          {done
            ? '菜谱和用量保留这一餐的版本。'
            : skip
              ? '本次食材余量保持原样，之后可盘点。'
              : '已按份数填好。实际用量不一样就展开改。'}
        </Text>
      </View>
      {stale && !done && (
        <View className="inline-warning">
          <Text>菜单改过了，按新配方核对已填的用量。</Text>
          <Link onClick={clearActual}>按当前配方重填</Link>
        </View>
      )}
      {!skip && (
        <View>
          <Link onClick={() => setExpanded(!expanded)}>
            {done || expanded || insufficient.length ? '收起或展开' : '展开'}用量明细
            {insufficient.length ? `（${insufficient.length} 项库存不足）` : ''}
          </Link>
          {(done || expanded || !!insufficient.length) &&
            base.map((i) => (
              <View
                className={
                  'consumption-row ' +
                  (!done && currentAmount(i) > (stock.get(ingredientKey(i)) || 0)
                    ? 'needs-stock'
                    : '')
                }
                key={ingredientKey(i)}
              >
                <View className="stock-copy">
                  <Text className="item-title">{i.name}</Text>
                  {!done && (
                    <Text className="small-muted">
                      可用 {Math.round((stock.get(ingredientKey(i)) || 0) * 1000) / 1000} {i.unit} ·
                      配方 {i.qty}
                    </Text>
                  )}
                </View>
                {done ? (
                  <Text>
                    {i.qty} {i.unit}
                  </Text>
                ) : (
                  <View className="quantity-line">
                    <Input
                      className="inline-amount"
                      type="digit"
                      cursorSpacing={24}
                      adjustPosition
                      value={
                        actual[ingredientKey(i)] === undefined
                          ? String(i.qty)
                          : String(actual[ingredientKey(i)])
                      }
                      onInput={(e) => setActual({ ...actual, [ingredientKey(i)]: e.detail.value })}
                    />
                    <Text>{i.unit}</Text>
                  </View>
                )}
              </View>
            ))}
        </View>
      )}
      {!done && !!insufficient.length && (
        <View className="inline-warning">
          <Text>有些食材库存不够。补记采购，或改小用量，再完成这一餐。</Text>
          <Link onClick={() => p.go('shopping', m.id)}>去补记采购</Link>
        </View>
      )}
      {done ? (
        <View className="card">
          <Text className="section-title">这餐的感受</Text>
          <Text className="muted">{m.feedback || '没有留下评价'}</Text>
        </View>
      ) : (
        <View>
          <Text className="section-title spaced">合不合心意？可以跳过</Text>
          <View className="rating-row">
            {['很喜欢', '还不错', '想换口味'].map((r) => (
              <Button
                key={r}
                className={'rating-button ' + (rating === r ? 'selected' : '')}
                onClick={() => setRating(rating === r ? '' : r)}
              >
                {r}
              </Button>
            ))}
          </View>
          <Link onClick={() => setSkip(!skip)}>
            {skip ? '恢复记录实际用量' : '这次只记录用餐，食材之后盘点'}
          </Link>
        </View>
      )}
      {done && <MealReviewCard input={{ mealId: m.id, revision: m.revision }} />}
      {done && canManageMeal(s, p.session.actorId, m) && (
        <Link
          className="danger-link"
          onClick={async () => {
            if (
              await confirm(
                '删除这条历史菜单？',
                '只删用餐记录，当前库存不会退回，也不会再扣一次。'
              )
            ) {
              await p.run('meal.delete', { mealId: m.id, revision: m.revision }, '用餐记录已删除')
              p.go('history')
            }
          }}
        >
          删除这条记录
        </Link>
      )}
      <ErrorBanner message={error} actionLabel="重试" onAction={() => void complete()} />
      <View className="sticky-actions">
        {done ? (
          <View>
            <Primary
              onClick={() =>
                p.go('recommend', undefined, { fromMealId: m.id, newMeal: 'yes', mealId: '' })
              }
            >
              再安排这一餐
            </Primary>
            <Link onClick={() => p.goTab('home')}>回到今天</Link>
          </View>
        ) : canManageMeal(s, p.session.actorId, m) ? (
          <Primary disabled={p.busy || !!insufficient.length} onClick={() => void complete()}>
            {skip ? '确认只记录用餐' : '确认消耗，完成这一餐'}
          </Primary>
        ) : (
          <View>
            <Text className="muted">要等 {closerNames} 核对用量，才能记下这一餐。</Text>
            <Primary onClick={remind}>提醒 TA 核对用量</Primary>
          </View>
        )}
        <Link onClick={() => p.goBackTo('meal')}>返回这餐菜单</Link>
      </View>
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
    }, {}),
    cancelled = s.meals
      .filter((m) => m.status === 'cancelled')
      .sort((a, b) => b.date.localeCompare(a.date))
  return (
    <View className="page-content">
      <View className="row between">
        <Text className="page-title">一起吃过的饭</Text>
        {!!meals.length &&
          s.members.find((member) => member.id === p.session.actorId)?.role !== 'member' && (
            <Button
              className="icon-button"
              aria-label="删除全部历史菜单"
              onClick={async () => {
                if (
                  await confirm(
                    '删除全部历史菜单？',
                    '只删除用餐记录，菜谱、当前餐次和库存保持原样。'
                  )
                )
                  await p.run('meal.deleteHistory', { revision: s.revision }, '历史菜单已删除')
              }}
            >
              <Icon name="trash-2" />
            </Button>
          )}
      </View>
      <Text className="muted">菜名和配方按当时的样子留着，后来改了也不影响。</Text>
      {meals.length ? (
        Object.entries(groups).map(([month, items]) => (
          <View key={month}>
            <Text className="history-month">{monthLabel(month)}</Text>
            {items.map((m) => (
              <View
                className="card history-card"
                key={m.id}
                onClick={() => p.go('complete', m.id)}
                aria-role="button"
                aria-label={`查看 ${dateWithWeek(m.date)} ${m.name} 的记录`}
              >
                <View className="row between">
                  <Text className="section-title">
                    {dateWithWeek(m.date)} · {m.name}
                  </Text>
                  <Tag>{m.servings} 人份</Tag>
                  {canManageMeal(s, p.session.actorId, m) && (
                    <Button
                      className="icon-button danger-icon"
                      aria-label={'删除' + m.date + m.name}
                      onClick={async (event) => {
                        event.stopPropagation()
                        if (
                          await confirm(
                            '删除这条历史菜单？',
                            '仅删除这次用餐记录，当前库存不会退回或再次扣减。'
                          )
                        )
                          await p.run(
                            'meal.delete',
                            { mealId: m.id, revision: m.revision },
                            '用餐记录已删除'
                          )
                      }}
                    >
                      <Icon name="trash-2" />
                    </Button>
                  )}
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
          title="还没有用餐记录"
          action={{ label: '发起一餐', onClick: () => p.go('meal') }}
        />
      )}
      {cancelled.length > 0 && (
        <View>
          <Text className="section-title spaced">已取消的餐次</Text>
          {cancelled.map((m) => (
            <View className="card row between" key={m.id}>
              <Text>
                {dateWithWeek(m.date)} · {m.name}
              </Text>
              {canManageMeal(s, p.session.actorId, m) && (
                <Link
                  className="danger-link"
                  onClick={async () => {
                    if (await confirm('删除这条记录', '只删这条已取消的餐次，菜谱和库存不动。'))
                      await p.run('meal.delete', { mealId: m.id }, '已删除取消记录')
                  }}
                >
                  删除
                </Link>
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  )
}
