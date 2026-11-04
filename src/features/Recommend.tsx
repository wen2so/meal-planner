import { View } from '@tarojs/components'
import { useRouter } from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { MealAssistant } from '../components/MealAssistant'
import { RepeatMeal } from '../components/RepeatMeal'
import { usePageTitle } from '../services/pageTitle'
export function RecommendPage() {
  const p = usePlanner(),
    s = useSpace(),
    meal = s.meals.find((m) => m.id === p.mealId && m.status === 'collecting')
  const params = useRouter().params
  const previous = s.meals.find((m) => m.id === params.fromMealId && m.status === 'completed')
  usePageTitle(previous ? '再吃这一餐' : '安排这一餐')
  return (
    <View className="page-content">
      {previous ? <RepeatMeal previous={previous} /> : <MealAssistant meal={meal} />}
    </View>
  )
}
