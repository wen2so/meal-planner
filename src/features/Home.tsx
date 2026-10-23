import { View, Text, Button } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { day, selectedIds } from '../domain'
import { MealAssistant } from '../components/MealAssistant'
import { Icon } from '../components/Icon'
import { Primary, NavLink, Tag } from '../components/ui'
import { friendlyDate } from '../services/format'
export default function HomePage() {
  const p = usePlanner(),
    s = useSpace(),
    today = day(Date.now())
  const meals = s.meals
    .filter((m) => ['collecting', 'cooking'].includes(m.status))
    .sort((a, b) => {
      const rank = (date: string) => (date === today ? 0 : date > today ? 1 : 2)
      return (
        rank(a.date) - rank(b.date) ||
        (a.date < today ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date))
      )
    })
  const current = meals.find((m) => m.date === today)
  const expiring = s.batches.filter(
    (b) =>
      b.qty > 0 &&
      b.expiresOn &&
      b.expiresOn >= today &&
      b.expiresOn <= day(Date.now() + 3 * 86400000)
  )
  return (
    <View className="page-content home-page">
      <View className="row between home-heading">
        <View>
          <Button className="home-space" onClick={() => p.go('settings')}>
            {s.name}
            <Icon name="chevron-down" />
          </Button>
          <Text className="page-title">今天，吃点喜欢的</Text>
        </View>
        <Text className="small-muted">{friendlyDate(today)}</Text>
      </View>
      {current ? (
        <View className="today-meal">
          <View className="row between">
            <Text className="section-title">{current.name}</Text>
            <Tag>{current.status === 'collecting' ? '家人一起选' : '菜单已定'}</Tag>
          </View>
          <Text className="muted">
            {current.servings} 人份 ·{' '}
            {current.status === 'collecting' ? selectedIds(current).length : current.dishes.length}{' '}
            道菜
          </Text>
          <Text className="small-muted">
            {s.members
              .filter((m) => current.diners.includes(m.id))
              .map((m) => m.name)
              .join('、')}
          </Text>
          <Primary onClick={() => p.go('meal', current.id)}>
            {current.status === 'collecting' ? '继续一起选菜' : '看看这餐，准备开饭'}
          </Primary>
          {current.status === 'cooking' && (
            <NavLink onClick={() => p.go('cooking', current.id)}>直接看做法</NavLink>
          )}
        </View>
      ) : (
        <MealAssistant />
      )}
      <View className="home-shortcuts">
        <Button onClick={() => p.goTab('menu')}>
          <Icon name="book" />
          <Text>家中菜谱</Text>
        </Button>
        <Button
          onClick={() => {
            p.setDraft(null)
            p.go('capture')
          }}
        >
          <Icon name="camera" />
          <Text>整理新菜</Text>
        </Button>
        <Button onClick={() => p.go('history')}>
          <Icon name="history" />
          <Text>吃过的饭</Text>
        </Button>
      </View>
      {expiring.length > 0 && (
        <View className="home-reminder" onClick={() => p.goTab('inventory')}>
          <Icon name="leaf" />
          <View>
            <Text className="item-title">{expiring[0].name}可以优先安排</Text>
            <Text className="small-muted">有 {expiring.length} 批食材临近登记日期</Text>
          </View>
          <Icon name="chevron-right" />
        </View>
      )}
      {meals
        .filter((m) => m.id !== current?.id)
        .map((m) => (
          <View className="upcoming-meal" key={m.id} onClick={() => p.go('meal', m.id)}>
            <View>
              <Text>
                {friendlyDate(m.date)} · {m.name}
              </Text>
              <Text className="small-muted">
                {m.date < today ? '之前的用餐还未收尾' : `${m.servings} 人份`}
              </Text>
            </View>
            <Icon name="chevron-right" />
          </View>
        ))}
      <NavLink onClick={() => p.go('recommend', undefined, { newMeal: 'yes', mealId: '' })}>
        另安排一餐
      </NavLink>
    </View>
  )
}
