import { Button, Image, Input, Text, View } from '@tarojs/components'
import { conflict, mealPeople } from '../domain'
import type { Dish } from '../domain'
import { usePlanner, useSpace } from '../services/context'
import { photoUrl } from '../services/photos'
import { useScopedState } from '../services/useScopedState'
import { Icon } from './Icon'
import { useMealSelection } from './MealBasket'
import { Empty } from './ui'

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

  return (
    <View className="peach-catalog">
      {!!dishes.length && (
        <>
          <View className="search-box">
            <Icon name="search" />
            <Input
              value={query}
              placeholder="搜菜名"
              confirmType="search"
              onInput={(e) => setQuery(e.detail.value)}
            />
            {query && (
              <Button className="icon-button" onClick={() => setQuery('')} aria-label="清除搜索">
                <Icon name="x" />
              </Button>
            )}
          </View>
          {categories.length > 1 && (
            <View className="filter-row rail meal-categories">
              {['', ...categories].map((item) => (
                <Button
                  className={'filter ' + (active === item ? 'selected' : '')}
                  key={item}
                  onClick={() => setCategory(item)}
                >
                  {item || '全部'}
                </Button>
              ))}
            </View>
          )}
        </>
      )}
      <View className="peach-dish-list">
        {visible.map((dish) => {
          const mine = selection.mine.includes(dish.id)
          const why = selecting ? conflict(dish, people, space.dietOptions) : ''
          const chosen = selecting ? selection.choosers(dish.id) : []
          return (
            <View className="peach-dish-row" key={dish.id}>
              <Button
                className="peach-dish-main"
                onClick={() => p.go('detail', dish.id, { origin: selecting ? 'meal' : 'library' })}
                aria-label={'查看' + dish.name}
              >
                <View className="peach-dish-image">
                  {dish.photo ? (
                    <Image
                      className="peach-dish-photo"
                      src={photoUrl(dish.photo)}
                      mode="aspectFill"
                    />
                  ) : (
                    <Icon name="utensils" />
                  )}
                </View>
                <View className="peach-dish-copy">
                  <Text className="item-title">{dish.name}</Text>
                  <Text className="small-muted">{dish.category}</Text>
                  {!!chosen.length && <Text className="small-muted">{chosen.join('、')} 想吃</Text>}
                  {!!why && <Text className="catalog-conflict">{why}</Text>}
                </View>
              </Button>
              {selecting && selection.canChoose && (
                <Button
                  className={'choose-button ' + (mine ? 'selected' : '')}
                  disabled={selection.pending.includes(dish.id) || (!!why && !mine)}
                  onClick={() => void selection.toggle(dish.id)}
                  aria-label={mine ? '撤回' + dish.name : '点' + dish.name}
                >
                  <View className="choose-button-face">
                    <Icon name={mine ? 'check-white' : 'plus'} />
                  </View>
                </Button>
              )}
            </View>
          )
        })}
        {!visible.length && (
          <Empty
            title={dishes.length ? '没找到这道菜' : '还没有菜谱'}
            action={
              dishes.length
                ? {
                    label: '清除筛选',
                    onClick: () => {
                      setQuery('')
                      setCategory('')
                    },
                  }
                : selecting
                  ? {
                      label: '添加菜谱',
                      onClick: () => {
                        p.setDraft(null)
                        p.go('edit')
                      },
                    }
                  : undefined
            }
          />
        )}
      </View>
    </View>
  )
}
