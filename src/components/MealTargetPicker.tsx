import { useState } from 'react'
import { View, Text, Button } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { day, selectedIds } from '../domain'
import { mealSlot, friendlyDate } from '../services/format'
import { Icon } from './Icon'
import { Link, Primary } from './ui'

/** 目标餐次统一入口；不再依赖最多 6 项的微信操作表。 */
export function MealTargetPicker() {
  const p = usePlanner(),
    s = useSpace(),
    [open, setOpen] = useState(false)
  const today = day(Date.now())
  const meals = s.meals
    .filter((m) => m.status === 'collecting' && m.diners.includes(p.session.actorId))
    .sort((a, b) => {
      const rank = (date: string) => (date === today ? 0 : date > today ? 1 : 2)
      return rank(a.date) - rank(b.date) || a.date.localeCompare(b.date)
    })
  const meal = s.meals.find((m) => m.id === p.mealId && m.status === 'collecting')
  async function create() {
    try {
      const id = await p.run('meal.create', {
        name: mealSlot(),
        date: today,
        diners: s.members.map((m) => m.id),
        servings: s.members.length,
      })
      p.setMealTarget(String(id))
      setOpen(false)
    } catch {
      /* run 已提示，保留当前选择 */
    }
  }
  return (
    <View>
      <Button
        className="meal-target"
        onClick={() => setOpen(true)}
        aria-label={
          meal
            ? `${friendlyDate(meal.date)}${meal.name}，${meal.servings}人份，已选${selectedIds(meal).length}道菜，选择餐次`
            : '选择餐次'
        }
      >
        <View className="meal-target-icon">
          <Icon name="cooking-pot" />
        </View>
        <View className="meal-target-copy">
          <Text className="item-title">
            {meal ? `${friendlyDate(meal.date)} · ${meal.name}` : '为哪一餐选菜？'}
          </Text>
          {meal && <Text className="small-muted">{meal.servings} 人份</Text>}
        </View>
        <Icon name="chevron-down" />
      </Button>
      {open && (
        <View className="sheet-mask" onClick={() => setOpen(false)}>
          <View className="sheet meal-target-sheet" onClick={(e) => e.stopPropagation()}>
            <View className="sheet-body">
              <View className="sheet-handle" />
              <View className="row between">
                <Text className="sheet-title">选择这一餐</Text>
                <Button
                  className="icon-button close-button"
                  onClick={() => setOpen(false)}
                  aria-label="关闭选择餐次"
                >
                  <Icon name="x" />
                </Button>
              </View>
              <Text className="muted">选好后，点菜会直接加入；也可以为今天新开一餐。</Text>
              <View className="meal-target-list">
                {meals.map((m) => (
                  <Button
                    key={m.id}
                    className={'meal-target-row ' + (meal?.id === m.id ? 'selected' : '')}
                    onClick={() => {
                      p.setMealTarget(m.id)
                      setOpen(false)
                    }}
                  >
                    <View>
                      <Text className="item-title">
                        {friendlyDate(m.date)} · {m.name}
                      </Text>
                      <Text className="small-muted">
                        {m.servings} 人份 · {m.diners.length} 位家人 · 已选 {selectedIds(m).length}{' '}
                        道
                      </Text>
                    </View>
                    <Icon name={meal?.id === m.id ? 'check' : 'chevron-right'} />
                  </Button>
                ))}
                {!meals.length && (
                  <Text className="muted spaced-small">现在还没有在选菜的餐次。</Text>
                )}
              </View>
              <Primary onClick={() => void create()}>为今天新开一餐</Primary>
              {meal && (
                <Link
                  onClick={() => {
                    p.setMealTarget('')
                    setOpen(false)
                  }}
                >
                  先浏览菜谱，不加入餐次
                </Link>
              )}
              <View className="safe-bottom" />
            </View>
          </View>
        </View>
      )}
    </View>
  )
}
