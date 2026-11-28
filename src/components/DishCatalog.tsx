import { Button, Image, ScrollView, View } from '@tarojs/components'
import { conflict, mealPeople } from '../domain'
import type { Dish } from '../domain'
import { usePlanner, useSpace } from '../services/context'
import { photoUrl } from '../services/photos'
import { useScopedState } from '../services/useScopedState'
import { Icon } from './Icon'
import { useMealSelection } from './MealBasket'
import { Button as UiButton, EmptyState, TextInput, Text } from './ui'

export function DishCatalog({
  dishes,
  selecting = false,
}: {
  dishes: Dish[]
  selecting?: boolean
}) {
  const p = usePlanner()
  const space = useSpace()
  const selection = useMealSelection()
  const [query, setQuery] = useScopedState('catalog-search', '')
  const [category, setCategory] = useScopedState('catalog-category', '')
  const categories = [...new Set(dishes.map((dish) => dish.category))]
  const active = categories.includes(category) ? category : ''
  const people = selection.meal ? mealPeople(space, selection.meal) : []
  const search = query.trim().toLowerCase()
  const visible = dishes.filter(
    (dish) =>
      (!active || dish.category === active) && (!search || dish.name.toLowerCase().includes(search))
  )
  const count = (name: string) => dishes.filter((dish) => !name || dish.category === name).length

  return (
    <View className="catalog">
      {!!dishes.length && (
        <>
          <View className="catalog-tools">
            <TextInput
              label="搜索菜名"
              isLabelHidden
              startIcon="search"
              hasClear
              value={query}
              onChange={setQuery}
              placeholder="搜菜名"
            />
          </View>
          {categories.length > 1 && (
            <ScrollView scrollX className="category-rail" enhanced showScrollbar={false}>
              <View className="category-tabs">
                {['', ...categories].map((item) => (
                  <Button
                    className={'category-tab' + (active === item ? ' active' : '')}
                    key={item}
                    onClick={() => setCategory(item)}
                  >
                    {item || '全部'}
                    <Text className="category-count">{count(item)}</Text>
                  </Button>
                ))}
              </View>
            </ScrollView>
          )}
        </>
      )}
      <View className="dish-list">
        {visible.map((dish) => {
          const mine = selection.mine.includes(dish.id)
          const why = selecting ? conflict(dish, people, space.dietOptions) : ''
          const chosen = selecting ? selection.choosers(dish.id) : []
          return (
            <View className="dish-row" key={dish.id}>
              <Button
                className="dish-main"
                onClick={() => p.go('detail', dish.id, { origin: selecting ? 'meal' : 'library' })}
                aria-label={'查看' + dish.name}
              >
                <View className="dish-thumb">
                  {dish.photo ? (
                    <Image className="dish-photo" src={photoUrl(dish.photo)} mode="aspectFill" />
                  ) : (
                    <Icon name="utensils" />
                  )}
                </View>
                <View className="dish-copy">
                  <Text className="dish-name">{dish.name}</Text>
                  <Text className="dish-meta">{dish.category}</Text>
                  {!!chosen.length && <Text className="dish-meta">{chosen.join('、')} 想吃</Text>}
                  {!!why && <Text className="dish-conflict">{why}</Text>}
                </View>
              </Button>
              {selecting && selection.canChoose && (
                <Button
                  className={'dish-pick' + (mine ? ' selected' : '')}
                  disabled={selection.pending.includes(dish.id) || (!!why && !mine)}
                  onClick={() => void selection.toggle(dish.id)}
                  aria-label={mine ? '撤回' + dish.name : '点' + dish.name}
                >
                  <View className="dish-pick-face">
                    <Icon name={mine ? 'check-white' : 'plus'} />
                  </View>
                </Button>
              )}
            </View>
          )
        })}
        {!visible.length && (
          <EmptyState
            title={dishes.length ? '没找到这道菜' : '还没有菜谱'}
            description={dishes.length ? '换个菜名或分类再找找。' : undefined}
            actions={
              dishes.length ? (
                <UiButton
                  variant="secondary"
                  onClick={() => {
                    setQuery('')
                    setCategory('')
                  }}
                >
                  清除筛选
                </UiButton>
              ) : selecting ? (
                <UiButton
                  variant="primary"
                  onClick={() => {
                    p.setDraft(null)
                    p.go('edit')
                  }}
                >
                  添加菜谱
                </UiButton>
              ) : undefined
            }
          />
        )}
      </View>
    </View>
  )
}
