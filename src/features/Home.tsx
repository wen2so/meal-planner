import { useRef } from 'react'
import { View, Text, Button, Image } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { day, mealDish, selectedIds } from '../domain'
import type { Dish } from '../domain'
import { Icon } from '../components/Icon'
import { Primary, Link } from '../components/ui'
import { FoodFriends } from '../components/FoodMotion'
import { WeatherPreferences } from '../components/WeatherPreferences'
import { photoUrl } from '../services/photos'
import { newId } from '../services/ids'

export default function HomePage() {
  const p = usePlanner()
  const space = useSpace()
  const lock = useRef(false)
  const today = day(Date.now())
  const meals = space.meals
    .filter((meal) => ['collecting', 'cooking'].includes(meal.status))
    .sort((a, b) => a.date.localeCompare(b.date))
  const current = meals.find((meal) => meal.date === today)
  const selected = current
    ? current.status === 'collecting'
      ? selectedIds(current)
          .map((id) => mealDish(space, current, id))
          .filter((dish): dish is Dish => !!dish)
      : current.dishes
    : []
  const expiring = space.batches.filter(
    (batch) =>
      batch.qty > 0 &&
      batch.expiresOn &&
      batch.expiresOn >= today &&
      batch.expiresOn <= day(Date.now() + 3 * 86400000)
  )
  async function openDinner() {
    if (current) {
      p.setMealTarget(current.id)
      p.go('meal', current.id)
      return
    }
    if (lock.current) return
    lock.current = true
    try {
      const id = await p.run('meal.create', {
        name: '晚餐',
        date: today,
        diners: space.members.map((member) => member.id),
        servings: Math.max(1, space.members.length),
        dishIds: [],
        requestId: newId(),
      })
      p.setMealTarget(String(id))
      p.go('meal', String(id))
    } finally {
      lock.current = false
    }
  }
  const date = new Date(Date.now() + 8 * 3600000)
  const dateText =
    date.getUTCMonth() +
    1 +
    ' 月 ' +
    date.getUTCDate() +
    ' 日 · 星期' +
    '日一二三四五六'[date.getUTCDay()]
  return (
    <View className="page-content home-page">
      <View className="row between home-context">
        <Button className="home-space-button" onClick={() => p.go('settings')}>
          <Text>{space.name}</Text>
          <Icon name="chevron-down" />
        </Button>
        <WeatherPreferences />
      </View>
      <View className="home-intro">
        <Text className="home-date">{dateText}</Text>
        <Text className="home-slogan">日子慢慢过，</Text>
        <Text className="home-slogan">饭要好好吃。</Text>
      </View>
      <View className="dinner-scene">
        <FoodFriends />
        <View className="dinner-scene-copy">
          <Text className="scene-eyebrow">TONIGHT, TOGETHER</Text>
          <Text className="scene-title">今晚，吃点喜欢的</Text>
          <View className="scene-people">
            <View className="scene-avatars">
              {space.members.slice(0, 3).map((member) => (
                <Text className="scene-avatar" key={member.id}>
                  {member.name.slice(0, 1)}
                </Text>
              ))}
            </View>
            <Text>
              {current ? current.diners.length : space.members.length} 位家人 ·{' '}
              {current?.servings || space.members.length} 人份
            </Text>
          </View>
          <Primary className="home-meal-action" disabled={p.busy} onClick={openDinner}>
            {current?.status === 'cooking' ? '今晚的菜单' : '一起选菜'}
            <Icon name="arrow" className="button-icon" />
          </Primary>
        </View>
      </View>
      <View className="inspiration-line">
        <Text>不知道吃什么？</Text>
        <Link
          onClick={() =>
            current
              ? p.go('recommend', current.id)
              : p.go('recommend', undefined, { newMeal: 'yes' })
          }
        >
          帮我搭配
        </Link>
        <Text>·</Text>
        <Link
          onClick={() =>
            current ? p.go('wheel', current.id) : p.go('wheel', undefined, { newMeal: 'yes' })
          }
        >
          转盘决定
        </Link>
      </View>
      {!!selected.length && (
        <Button className="tonight-preview" onClick={() => p.go('meal', current!.id)}>
          <View className="preview-thumbs">
            {selected.slice(0, 3).map((dish) =>
              dish.photo ? (
                <Image key={dish.id} src={photoUrl(dish.photo)} mode="aspectFill" />
              ) : (
                <View className="preview-thumb-empty" key={dish.id}>
                  <Icon name="utensils" />
                </View>
              )
            )}
          </View>
          <View className="tonight-copy">
            <Text>已经选了 {selected.length} 道菜</Text>
            <Text className="small-muted">看看家人都选了什么</Text>
          </View>
          <Icon name="chevron-right" />
        </Button>
      )}
      {!!expiring.length && (
        <Button className="fresh-whisper" onClick={() => p.goTab('inventory')}>
          <View className="tiny-pea" />
          <Text>{expiring[0].name}快到期了，趁新鲜用上</Text>
          <Icon name="chevron-right" />
        </Button>
      )}
      {meals
        .filter((meal) => meal.id !== current?.id)
        .slice(0, 1)
        .map((meal) => (
          <Link key={meal.id} onClick={() => p.go('meal', meal.id)}>
            看看{meal.date}的{meal.name}
          </Link>
        ))}
    </View>
  )
}
