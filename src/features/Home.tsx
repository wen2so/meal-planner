import { View, Text } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { day, mealDish, selectedIds } from '../domain'
import type { Dish } from '../domain'
import { MealAssistant } from '../components/MealAssistant'
import { Icon } from '../components/Icon'
import { Primary, NavLink, Tag } from '../components/ui'
import { dayGreeting, friendlyDate } from '../services/format'
import { WeatherPreferences } from '../components/WeatherPreferences'
import { shortages } from '../domain/recommend'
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
  const currentDishes = current
    ? current.status === 'collecting'
      ? selectedIds(current)
          .map((id) => mealDish(s, current, id))
          .filter((d): d is Dish => !!d)
      : current.dishes
    : []
  const needShopping =
    current?.status === 'cooking' &&
    shortages(s, current.dishes, current.servings, Date.now()).length > 0
  const expiring = s.batches.filter(
    (b) =>
      b.qty > 0 &&
      b.expiresOn &&
      b.expiresOn >= today &&
      b.expiresOn <= day(Date.now() + 3 * 86400000)
  )
  return (
    <View className="page-content home-page">
      <View className="row between home-context">
        <Text className="home-space">{s.name}</Text>
        <WeatherPreferences />
      </View>
      <View className="row between home-heading">
        <View>
          <Text className="page-title">{dayGreeting()}，吃点喜欢的</Text>
        </View>
        <Text className="small-muted">{friendlyDate(today)}</Text>
      </View>
      {current ? (
        <View className="today-meal">
          <View className="row between">
            <Text className="section-title">{current.name}</Text>
            <Tag>{current.status === 'collecting' ? '一起选菜' : '菜单已定'}</Tag>
          </View>
          <Text className="muted">
            {current.servings} 人份 ·{' '}
            {current.status === 'collecting' ? selectedIds(current).length : current.dishes.length}{' '}
            道菜
          </Text>
          <Text className="home-dishes">
            {currentDishes.length
              ? currentDishes
                  .slice(0, 3)
                  .map((d) => d.name)
                  .join('、') + (currentDishes.length > 3 ? ` 等 ${currentDishes.length} 道` : '')
              : '还没选菜，先挑几道想吃的'}
          </Text>
          <Text className="small-muted">
            {s.members
              .filter((m) => current.diners.includes(m.id))
              .map((m) => m.name)
              .join('、')}
          </Text>
          <Primary
            onClick={() =>
              p.go(
                current.status === 'collecting' ? 'meal' : needShopping ? 'shopping' : 'cooking',
                current.id
              )
            }
          >
            {current.status === 'collecting'
              ? '继续一起选菜'
              : needShopping
                ? '查看采购清单'
                : '开始做饭'}
          </Primary>
        </View>
      ) : (
        <MealAssistant auto />
      )}
      {expiring.length > 0 && (
        <View
          className="home-reminder"
          onClick={() => p.goTab('inventory')}
          aria-role="button"
          aria-label={`查看临期食材，共 ${expiring.length} 批`}
        >
          <Icon name="leaf" />
          <View>
            <Text className="item-title">{expiring[0].name}可以优先安排</Text>
            <Text className="small-muted">有 {expiring.length} 批食材临近保质期</Text>
          </View>
          <Icon name="chevron-right" />
        </View>
      )}
      {meals
        .filter((m) => m.id !== current?.id)
        .map((m) => (
          <View
            className="upcoming-meal"
            key={m.id}
            onClick={() => p.go('meal', m.id)}
            aria-role="button"
            aria-label={`打开${friendlyDate(m.date)}的${m.name}`}
          >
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
      {current && (
        <NavLink onClick={() => p.go('recommend', undefined, { newMeal: 'yes', mealId: '' })}>
          另安排一餐
        </NavLink>
      )}
    </View>
  )
}
