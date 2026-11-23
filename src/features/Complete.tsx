import { useState } from 'react'
import { View, Text, Button, Image } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { MealReviewCard } from '../components/MealReviewCard'
import { Primary, Link, NavLink, Empty, Tag, confirm, ErrorBanner } from '../components/ui'
import { Icon } from '../components/Icon'
import { canManageMeal } from '../domain'
import { photoUrl } from '../services/photos'
import { dateWithWeek, monthLabel } from '../services/format'
import { usePageTitle } from '../services/pageTitle'
import { FoodMotion } from '../components/FoodMotion'

export function CompletePage() {
  const p = usePlanner()
  const s = useSpace()
  const meal = s.meals.find((item) => item.id === p.mealId)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const completed = meal?.status === 'completed'
  usePageTitle(completed ? '用餐记录' : '吃过了')
  if (!meal || !['cooking', 'completed'].includes(meal.status))
    return (
      <Empty
        title="菜单还没定好"
        action={{ label: '返回本餐菜单', onClick: () => p.goBackTo('meal') }}
      />
    )

  async function finish() {
    if (!meal || saving) return
    setSaving(true)
    setError('')
    try {
      await p.run('meal.complete', { mealId: meal.id, revision: meal.revision })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  return (
    <View className="page-content has-sticky-actions">
      <View className="completion-heading">
        {completed && <FoodMotion kind="success" />}
        <Text className="page-title">{completed ? '这顿饭记下了' : '记下这顿饭'}</Text>
        <Text className="muted">
          {dateWithWeek(meal.date)} · {meal.name}
        </Text>
      </View>
      <View className="confirmed-menu">
        {meal.dishes.map((dish) => (
          <Button
            className="menu-summary-row"
            key={dish.id}
            onClick={() => p.go('detail', dish.id, { origin: 'meal', mealId: meal.id })}
          >
            <Text className="menu-summary-name">{dish.name}</Text>
            <Icon name="chevron-right" />
          </Button>
        ))}
      </View>
      {!!meal.feedback && <Text className="muted">{meal.feedback}</Text>}
      <ErrorBanner message={error} />
      <View className="sticky-actions">
        {completed ? (
          <Primary onClick={() => p.goTab('home')}>回到今天</Primary>
        ) : (
          canManageMeal(s, p.session.actorId, meal) && (
            <Primary disabled={saving} onClick={() => void finish()}>
              吃过了
            </Primary>
          )
        )}
        <Link onClick={() => p.goBackTo('meal')}>返回本餐菜单</Link>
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
