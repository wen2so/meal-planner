import { useState } from 'react'
import { View, Image } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { Icon } from '../components/Icon'
import { canManageMeal } from '../domain'
import { photoUrl } from '../services/photos'
import { dateWithWeek, monthLabel } from '../services/format'
import { usePageTitle } from '../services/pageTitle'
import { FoodMotion } from '../components/FoodMotion'
import {
  Banner,
  Button,
  EmptyState,
  Heading,
  IconButton,
  List,
  ListItem,
  Section,
  Text,
  Token,
  confirm,
} from '../components/ui'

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
      <View className="page-content">
        <EmptyState
          title="菜单还没定好"
          actions={
            <Button variant="primary" onClick={() => p.goBackTo('meal')}>
              返回本餐菜单
            </Button>
          }
        />
      </View>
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
    <View className="page-content has-sticky-bar">
      <View className="complete-header">
        {completed && <FoodMotion kind="success" />}
        <Heading level={1}>{completed ? '这顿饭记下了' : '记下这顿饭'}</Heading>
        <Text className="complete-meta">
          {dateWithWeek(meal.date)} · {meal.name}
        </Text>
      </View>
      <View className="menu-list">
        {meal.dishes.map((dish) => (
          <View
            className="menu-row"
            key={dish.id}
            onClick={() => p.go('detail', dish.id, { origin: 'meal', mealId: meal.id })}
          >
            <Text className="menu-name">{dish.name}</Text>
            <Icon name="chevron-right" />
          </View>
        ))}
      </View>
      {!!meal.feedback && <Text tone="secondary">{meal.feedback}</Text>}
      <Banner status="error" title={error} />
      <View className="sticky-bar">
        {completed ? (
          <Button variant="primary" block onClick={() => p.goTab('home')}>
            回到今天
          </Button>
        ) : (
          canManageMeal(s, p.session.actorId, meal) && (
            <Button variant="primary" block disabled={saving} onClick={() => void finish()}>
              吃过了
            </Button>
          )
        )}
        <Button variant="ghost" block onClick={() => p.goBackTo('meal')}>
          返回本餐菜单
        </Button>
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
  const manager = (meal: (typeof s.meals)[number]) => canManageMeal(s, p.session.actorId, meal)
  return (
    <View className="page-content">
      <View className="page-header">
        <View className="page-header-copy">
          <Heading level={1}>一起吃过的饭</Heading>
          <Text type="supporting">菜名和配方按当时的样子留着，后来改了也不影响。</Text>
        </View>
        {!!meals.length && manager(meals[0]) && (
          <View className="page-actions">
            <IconButton
              icon="trash-2"
              label="删除全部历史菜单"
              variant="destructive"
              onClick={async () => {
                if (
                  await confirm(
                    '删除全部历史菜单？',
                    '只删除用餐记录，菜谱、当前餐次和库存保持原样。'
                  )
                )
                  await p.run('meal.deleteHistory', { revision: s.revision }, '历史菜单已删除')
              }}
            />
          </View>
        )}
      </View>
      {meals.length ? (
        Object.entries(groups).map(([month, items]) => (
          <View key={month}>
            <Text className="history-month">{monthLabel(month)}</Text>
            {items.map((m) => (
              <View
                className="history-item"
                key={m.id}
                onClick={() => p.go('complete', m.id)}
                aria-role="button"
                aria-label={`查看 ${dateWithWeek(m.date)} ${m.name} 的记录`}
              >
                <View className="history-head">
                  <Heading level={4}>
                    {dateWithWeek(m.date)} · {m.name}
                  </Heading>
                  <Token>{m.servings} 人份</Token>
                  {manager(m) && (
                    <IconButton
                      icon="trash-2"
                      label={'删除' + m.date + m.name}
                      variant="destructive"
                      onClick={async (event) => {
                        event?.stopPropagation?.()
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
                    />
                  )}
                </View>
                <View className="history-photos">
                  {m.dishes.slice(0, 3).map((d) => (
                    <View className="history-photo" key={d.id}>
                      <Image src={photoUrl(d.photo)} mode="aspectFill" />
                      {!d.photo && <Text className="history-note">示意图</Text>}
                    </View>
                  ))}
                </View>
                <Text type="supporting">
                  {m.dishes
                    .slice(0, 3)
                    .map((d) => d.name)
                    .join('、')}
                  {m.dishes.length > 3 ? ` 等 ${m.dishes.length} 道` : ''}
                </Text>
                <View className="history-feedback">
                  <Icon name={m.feedback ? 'heart-filled' : 'heart'} />
                  <Text tone="secondary">{m.feedback || '没有留下评价'}</Text>
                </View>
              </View>
            ))}
          </View>
        ))
      ) : (
        <EmptyState
          icon="history"
          title="还没有用餐记录"
          actions={
            <Button variant="primary" onClick={() => p.go('meal')}>
              发起一餐
            </Button>
          }
        />
      )}
      {cancelled.length > 0 && (
        <Section>
          <Heading level={3}>已取消的餐次</Heading>
          <List>
            {cancelled.map((m) => (
              <ListItem
                key={m.id}
                title={dateWithWeek(m.date) + ' · ' + m.name}
                endContent={
                  manager(m) ? (
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={async () => {
                        if (await confirm('删除这条记录', '只删这条已取消的餐次，菜谱和库存不动。'))
                          await p.run('meal.delete', { mealId: m.id }, '已删除取消记录')
                      }}
                    >
                      删除
                    </Button>
                  ) : undefined
                }
              />
            ))}
          </List>
        </Section>
      )}
    </View>
  )
}
