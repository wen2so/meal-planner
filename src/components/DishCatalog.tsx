import { useEffect, useState } from 'react'
import { Button, Image, Input, ScrollView, Switch, Text, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import type { Dish } from '../domain'
import { conflict, mealPeople } from '../domain'
import { defaultDietOptions } from '../domain/diet'
import { shortages } from '../domain/recommend'
import { DISH_CATEGORIES } from '../services/constants'
import { filterCatalogDishes } from '../services/catalog-filter'
import { usePlanner, useSpace } from '../services/context'
import { useScopedState } from '../services/useScopedState'
import { photoUrl } from '../services/photos'
import { useMealSelection } from './MealBasket'
import { WishButton } from './WishButton'
import { MultiChoice } from './MultiChoice'
import { Icon } from './Icon'
import { Empty, Link, Primary } from './ui'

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
  const [wished, setWished] = useScopedState('catalog-wished', false)
  const [categories, setCategories] = useScopedState<string[]>('catalog-categories-v3', [])
  const [tags, setTags] = useScopedState<string[]>('catalog-tags-v3', [])
  const [allergens, setAllergens] = useScopedState<string[]>('catalog-allergens-v3', [])
  const [fast, setFast] = useScopedState('catalog-fast', false)
  const [stockOnly, setStockOnly] = useScopedState('catalog-stock', false)
  const [filterOpen, setFilterOpen] = useState(false)
  const allCategories = [...new Set([...DISH_CATEGORIES, ...dishes.map((dish) => dish.category)])]
  const allTags = [...new Set([...(space.tags || []), ...dishes.flatMap((dish) => dish.tags)])]
  const availableAllergens = (space.dietOptions || defaultDietOptions()).filter(
    (item) => item.kind === 'allergen'
  )
  const people = selection.meal ? mealPeople(space, selection.meal) : []
  const visible = filterCatalogDishes(dishes, query, tags).filter(
    (dish) =>
      (!wished || (space.wishes[p.session.actorId] || []).includes(dish.id)) &&
      (!categories.length || categories.includes(dish.category)) &&
      (!fast || dish.minutes <= 15) &&
      (!stockOnly || !shortages(space, [dish], selection.meal?.servings || 1, Date.now()).length) &&
      !conflict(
        dish,
        [{ id: 'filter', name: '筛选', role: 'member', preferences: [], allergies: allergens }],
        space.dietOptions
      )
  )
  const count =
    categories.length + tags.length + allergens.length + Number(fast) + Number(stockOnly)
  const change = (values: string[], value: string) =>
    values.includes(value) ? values.filter((item) => item !== value) : [...values, value]
  function clear() {
    setQuery('')
    setCategories([])
    setTags([])
    setAllergens([])
    setFast(false)
    setStockOnly(false)
    setWished(false)
  }
  useEffect(() => {
    if (!filterOpen) return
    Taro.eventCenter.trigger('planner:overlay', true)
    return () => {
      Taro.eventCenter.trigger('planner:overlay', false)
    }
  }, [filterOpen])
  useEffect(() => {
    setTags((current) => current.filter((item) => allTags.includes(item)))
    setAllergens((current) =>
      current.filter((item) => availableAllergens.some((option) => option.name === item))
    )
  }, [space.id, space.revision])
  return (
    <View className="peach-catalog">
      <View className="peach-search-row">
        <View className="search-box">
          <Icon name="search" />
          <Input
            value={query}
            placeholder="搜一道想吃的菜"
            confirmType="search"
            onInput={(event) => setQuery(event.detail.value)}
          />
          {!!query && (
            <Button className="icon-button" onClick={() => setQuery('')} aria-label="清除搜索">
              <Icon name="x" />
            </Button>
          )}
        </View>
        <Button
          className="peach-filter-button"
          onClick={() => setFilterOpen(true)}
          aria-label="筛选分类、标签和过敏原"
        >
          <Icon name="sliders-horizontal" />
        </Button>
      </View>
      <View className="catalog-switch-row">
        <View className="catalog-switch">
          <Button className={!wished ? 'active' : ''} onClick={() => setWished(false)}>
            全部
          </Button>
          <Button className={wished ? 'active' : ''} onClick={() => setWished(true)}>
            <Icon name="heart" />
            想吃
          </Button>
        </View>
        <Link onClick={() => setFilterOpen(true)}>
          {count ? count + ' 个筛选条件' : visible.length + ' 道家里的味道'}
        </Link>
      </View>
      {!!count && (
        <View className="applied-catalog-filters">
          {[...categories, ...tags, ...allergens.map((item) => '避开' + item)]
            .slice(0, 3)
            .map((item) => (
              <Text className="tag" key={item}>
                {item}
              </Text>
            ))}
          <Link onClick={clear}>清空</Link>
        </View>
      )}
      <View className="peach-dish-list">
        {visible.map((dish) => {
          const mine = selection.mine.includes(dish.id)
          const why = selecting ? conflict(dish, people, space.dietOptions) : ''
          const chooserNames = selecting
            ? Object.entries(selection.meal?.selections || {})
                .filter(([, ids]) => ids.includes(dish.id))
                .map(([id]) => space.members.find((member) => member.id === id)?.name || '家人')
            : []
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
                  <Text className="small-muted">
                    {dish.minutes} 分钟
                    {dish.tags.length ? ' · ' + dish.tags.slice(0, 2).join(' / ') : ''}
                  </Text>
                  {!!(why || chooserNames.length) && (
                    <Text className={why ? 'catalog-conflict' : 'small-muted'}>
                      {why || chooserNames.slice(0, 3).join('、') + '已选'}
                    </Text>
                  )}
                </View>
              </Button>
              {selecting && selection.canChoose ? (
                <Button
                  className={'choose-button ' + (mine ? 'selected' : '')}
                  disabled={selection.pending.includes(dish.id) || (!!why && !mine)}
                  onClick={() => void selection.toggle(dish.id)}
                  aria-label={mine ? '取消选择' + dish.name : '选择' + dish.name}
                >
                  <View className="choose-button-face">
                    <Icon name={mine ? 'check-white' : 'plus'} />
                  </View>
                </Button>
              ) : !selecting ? (
                <WishButton dishId={dish.id} className="inline" />
              ) : null}
            </View>
          )
        })}
        {!visible.length && (
          <Empty
            title={count || query || wished ? '没有找到合适的菜' : '家里的菜谱还空着'}
            description={
              count || query || wished ? '换个标签，也许会有新发现。' : '记一道家里喜欢的菜。'
            }
            action={
              count || query || wished
                ? { label: '清除筛选', onClick: clear }
                : { label: '记一道菜', onClick: () => p.go('capture') }
            }
          />
        )}
      </View>
      {filterOpen && (
        <View className="sheet-mask" onClick={() => setFilterOpen(false)}>
          <View className="sheet catalog-filter-sheet" onClick={(event) => event.stopPropagation()}>
            <View className="sheet-handle" />
            <View className="row between">
              <Text className="sheet-title">挑一点合口味的</Text>
              <Button
                className="icon-button"
                onClick={() => setFilterOpen(false)}
                aria-label="关闭筛选"
              >
                <Icon name="x" />
              </Button>
            </View>
            <ScrollView scrollY className="catalog-filter-body">
              <Text className="section-title">菜品分类</Text>
              <View className="filter-choice-wrap">
                {allCategories.map((item) => (
                  <Button
                    key={item}
                    className={'filter ' + (categories.includes(item) ? 'selected' : '')}
                    onClick={() => setCategories(change(categories, item))}
                  >
                    {item}
                  </Button>
                ))}
              </View>
              <View className="row between spaced">
                <Text className="section-title">按标签找菜</Text>
                <Link onClick={() => p.go('settings', undefined, { form: 'tags' })}>管理标签</Link>
              </View>
              <View className="filter-choice-wrap">
                {allTags.map((item) => (
                  <Button
                    key={item}
                    className={'filter ' + (tags.includes(item) ? 'selected' : '')}
                    onClick={() => setTags(change(tags, item))}
                  >
                    {item}
                  </Button>
                ))}
              </View>
              {!allTags.length && <Text className="small-muted">记菜谱时可以自己添加标签。</Text>}
              <Text className="section-title spaced">想避开的过敏原</Text>
              <MultiChoice
                label="想避开的过敏原"
                value={allergens.join('、')}
                options={availableAllergens}
                onChange={(value) => setAllergens(value.split('、').filter(Boolean))}
                onManage={() => p.go('settings', undefined, { form: 'diet', kind: 'allergen' })}
              />
              <View className="switch-row">
                <Text>15 分钟以内</Text>
                <Switch
                  checked={fast}
                  color="#b05b40"
                  onChange={(event) => setFast(event.detail.value)}
                />
              </View>
              <View className="switch-row">
                <Text>家里食材就够了</Text>
                <Switch
                  checked={stockOnly}
                  color="#b05b40"
                  onChange={(event) => setStockOnly(event.detail.value)}
                />
              </View>
            </ScrollView>
            <View className="catalog-filter-footer">
              <Button className="soft-button" onClick={clear}>
                重置
              </Button>
              <Primary onClick={() => setFilterOpen(false)}>看看这 {visible.length} 道</Primary>
            </View>
          </View>
        </View>
      )}
    </View>
  )
}
