import { useEffect, useState } from 'react'
import { Button, Image, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { DishCatalog } from '../components/DishCatalog'
import { Icon } from '../components/Icon'
import { canManageMeal, day, mealSlot } from '../domain'
import { usePlanner, useSpace } from '../services/context'
import { friendlyDate } from '../services/format'
import { photoUrl } from '../services/photos'
import { usePageTitle } from '../services/pageTitle'
import {
  Banner,
  Button as UiButton,
  EmptyState,
  FormSheet,
  IconButton,
  confirm,
  Text,
  Heading,
} from '../components/ui'

export function MealPage() {
  const p = usePlanner()
  const s = useSpace()
  const today = day(Date.now())
  const meal = p.mealId
    ? s.meals.find((item) => item.id === p.mealId)
    : s.meals.find((item) => item.date === today && ['collecting', 'cooking'].includes(item.status))
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (meal && meal.id !== p.mealId) p.setMealTarget(meal.id)
    setError('')
  }, [s.id, meal?.id])
  usePageTitle(meal ? '本餐菜单' : '一起点菜')

  async function write(action: string, data: Record<string, unknown>) {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      return await p.run(action, data)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  if (!meal) {
    return (
      <View className="page-content">
        <EmptyState
          title={p.mealId ? '找不到这顿饭' : '今天还没开餐'}
          actions={
            p.mealId ? (
              <UiButton variant="primary" onClick={() => p.goTab('home')}>
                返回今天
              </UiButton>
            ) : (
              <UiButton
                variant="primary"
                onClick={async () => {
                  const id = await write('meal.open', {})
                  if (id) p.setMealTarget(String(id))
                }}
              >
                发起{mealSlot()}
              </UiButton>
            )
          }
        />
        <Banner status="error" title={error} />
      </View>
    )
  }
  const manager = canManageMeal(s, p.session.actorId, meal)
  const collecting = meal.status === 'collecting'
  const canChoose = meal.diners.includes(p.session.actorId)
  const title = collecting
    ? '一起点菜'
    : meal.status === 'completed'
      ? '这顿吃过了'
      : meal.status === 'cancelled'
        ? '这顿饭取消了'
        : '菜单定好了'
  const dishes = [...s.dishes.filter((item) => !item.archived), ...(meal.candidates || [])]
  const currentMeal = meal
  function tools() {
    const entries = [
      ...(collecting
        ? [{ label: '调整日期和餐名', action: () => setEditing(true) }]
        : [{ label: '重新点菜', action: () => write('meal.reopen', { mealId: currentMeal.id }) }]),
      ...(s.members.length > 1 &&
      s.members.find((member) => member.id === p.session.actorId)?.role !== 'member'
        ? [
            {
              label: '邀请新家人',
              action: () => p.go('settings', undefined, { form: 'invite', mealId: currentMeal.id }),
            },
          ]
        : []),
      {
        label: '取消这顿饭',
        action: async () => {
          if (await confirm('取消这顿饭？', '家人会看到这顿饭已取消。'))
            await write('meal.cancel', { mealId: currentMeal.id })
        },
      },
    ]
    void Taro.showActionSheet({ itemList: entries.map((entry) => entry.label) })
      .then(({ tapIndex }) => entries[tapIndex]?.action())
      .catch(() => {})
  }

  return (
    <View className={'page-content catalog-page' + (collecting ? ' has-basket' : '')}>
      <View className="page-header">
        <View className="page-header-copy">
          <Text type="supporting">
            {friendlyDate(meal.date)} · {meal.name}
          </Text>
          <Heading level={1}>{title}</Heading>
        </View>
        <View className="page-actions">
          {s.members.length > 1 && (collecting || meal.status === 'cooking') && (
            <UiButton variant="secondary" size="sm" icon="share-2-green" openType="share">
              分享本餐
            </UiButton>
          )}
          {manager && (collecting || meal.status === 'cooking') && (
            <IconButton icon="ellipsis" label="本餐设置" onClick={tools} />
          )}
        </View>
      </View>
      {!!meal.preference && <Text className="meal-preference">本餐偏好 · {meal.preference}</Text>}
      <Banner status="error" title={error} />
      {collecting ? (
        <>
          {!canChoose && (
            <UiButton
              variant="primary"
              block
              disabled={saving}
              onClick={() => void write('meal.join', { mealId: meal.id })}
            >
              加入点菜
            </UiButton>
          )}
          <DishCatalog dishes={dishes} selecting />
        </>
      ) : (
        <>
          <View className="menu-list">
            {meal.dishes.map((dish) => (
              <Button
                key={dish.id}
                className="menu-row"
                onClick={() => p.go('detail', dish.id, { origin: 'meal', mealId: meal.id })}
              >
                <View className="menu-thumb">
                  {dish.photo ? (
                    <Image src={photoUrl(dish.photo)} mode="aspectFill" />
                  ) : (
                    <Icon name="utensils" />
                  )}
                </View>
                <Text className="menu-name">{dish.name}</Text>
                <Icon name="chevron-right" />
              </Button>
            ))}
          </View>
          {meal.status === 'cooking' && (
            <View className="meal-next">
              <UiButton variant="primary" block onClick={() => p.go('cooking', meal.id)}>
                看做法
              </UiButton>
              {manager && (
                <UiButton
                  variant="ghost"
                  block
                  isDisabled={saving}
                  onClick={() =>
                    void write('meal.complete', { mealId: meal.id, revision: meal.revision })
                  }
                >
                  吃过了
                </UiButton>
              )}
            </View>
          )}
          {meal.status === 'completed' && (
            <UiButton variant="ghost" onClick={() => p.go('complete', meal.id)}>
              查看用餐记录
            </UiButton>
          )}
        </>
      )}
      {editing && (
        <FormSheet
          title="调整这一餐"
          fields={[
            { key: 'name', label: '餐名', value: meal.name, required: true, maxLength: 24 },
            { key: 'date', label: '日期', value: meal.date, type: 'date', required: true },
          ]}
          submit="保存安排"
          onClose={() => setEditing(false)}
          onSubmit={async (values) => {
            await p.run('meal.update', {
              ...values,
              mealId: meal.id,
              revision: meal.revision,
              diners: meal.diners,
              servings: meal.servings,
            })
            setEditing(false)
          }}
        />
      )}
    </View>
  )
}
