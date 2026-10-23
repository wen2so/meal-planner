import { View } from '@tarojs/components'
import { useRouter } from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { MealAssistant } from '../components/MealAssistant'
import { RepeatMeal } from '../components/RepeatMeal'
export function RecommendPage() {
  const p = usePlanner(),
    s = useSpace(),
    meal = s.meals.find((m) => m.id === p.mealId && m.status === 'collecting')
  const params = useRouter().params
  const previous = s.meals.find((m) => m.id === params.fromMealId && m.status === 'completed')
  return (
    <View className="page-content">
      {previous ? <RepeatMeal previous={previous} /> : <MealAssistant meal={meal} />}
    </View>
  )
}
