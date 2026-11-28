import { View } from '@tarojs/components'

import Taro from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { mealDish } from '../domain'
import { DishForm } from './Dishes'
export function DishEditorPage() {
  const p = usePlanner(),
    s = useSpace(),
    meal = s.meals.find((m) => m.id === p.mealId)
  const dish = p.dishId
    ? s.dishes.find((d) => d.id === p.dishId && !d.archived) || mealDish(s, meal, p.dishId)
    : undefined
  return (
    <View>
      <DishForm
        key={dish?.id || p.draft?.photo || 'new'}
        fullPage
        onDraft={
          p.draft?.proposal
            ? (dish) => {
                const proposal = p.draft!.proposal!
                Taro.setStorageSync(
                  `plan-edit:${p.session.actorId}:${s.id}:${proposal.taskId}:${proposal.recipeId}`,
                  dish
                )
                p.setDraft(null)
                p.goBack()
              }
            : undefined
        }
        dish={dish}
        initial={!dish ? p.draft?.dish : undefined}
        onClose={p.goBack}
        onSaved={() => {
          p.setDraft(null)
          p.goBack()
        }}
      />
    </View>
  )
}
