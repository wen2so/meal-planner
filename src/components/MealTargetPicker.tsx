import { View, Text, Button } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { day } from '../domain'
import { mealSlot, friendlyDate } from '../services/format'
import { Icon } from './Icon'
export function MealTargetPicker() {
  const p = usePlanner(),
    s = useSpace(),
    meal = s.meals.find((m) => m.id === p.mealId && m.status === 'collecting')
  async function select() {
    const meals = s.meals.filter(
      (m) => m.status === 'collecting' && m.diners.includes(p.session.actorId)
    )
    const choice = await Taro.showActionSheet({
      itemList: [
        ...meals.map((m) => `${m.date} · ${m.name} · ${m.servings} 人份`),
        '为今天新开一餐',
        ...(meal ? ['先浏览菜谱'] : []),
      ],
    }).catch(() => null)
    if (!choice) return
    if (choice.tapIndex < meals.length) p.setMealTarget(meals[choice.tapIndex].id)
    else if (choice.tapIndex === meals.length) {
      try {
        const id = await p.run('meal.create', {
          name: mealSlot(),
          date: day(Date.now()),
          diners: s.members.map((m) => m.id),
          servings: s.members.length,
        })
        p.setMealTarget(String(id))
      } catch {
        /* run 已提示 */
      }
    } else p.setMealTarget('')
  }
  return (
    <Button className="meal-target" onClick={() => void select()}>
      <View>
        <Text className="item-title">
          {meal ? `${friendlyDate(meal.date)} · ${meal.name}` : '先浏览，或为这一餐选菜'}
        </Text>
        <Text className="small-muted">
          {meal
            ? `${meal.servings} 人份 · ${meal.diners.length} 位家人`
            : '选好目标后，点菜就能直接加入'}
        </Text>
      </View>
      <Icon name="chevron-down" />
    </Button>
  )
}
