import { useEffect, useRef, useState } from 'react'
import { View, Text, Image, Input, Button, ScrollView } from '@tarojs/components'
import Taro, { useDidHide, useDidShow } from '@tarojs/taro'
import type { Dish } from '../domain'
import { conflict, mealPeople } from '../domain'
import { DISH_CATEGORIES } from '../services/constants'
import { usePlanner, useSpace } from '../services/context'
import { useScopedState } from '../services/useScopedState'
import { photoUrl } from '../services/photos'
import { useMealSelection } from './MealBasket'
import { WishButton } from './WishButton'
import { Icon } from './Icon'
import { Empty } from './ui'

export function DishCatalog({
  dishes,
  selecting = false,
}: {
  dishes: Dish[]
  selecting?: boolean
}) {
  const p = usePlanner(),
    s = useSpace(),
    c = useMealSelection()
  const [query, setQuery] = useScopedState('catalog-search', '')
  const [source, setSource] = useScopedState('catalog-source', 'categories')
  const [category, setCategory] = useScopedState('catalog-category', '')
  const [savedScroll, setSavedScroll] = useScopedState('catalog-scroll', 0)
  const [scrollTop, setScrollTop] = useState(savedScroll),
    [into, setInto] = useState('')
  const [height, setHeight] = useState(420)
  const positions = useRef<{ id: string; top: number }[]>([]),
    scrollRef = useRef(savedScroll)
  const writeTimer = useRef<ReturnType<typeof setTimeout>>(),
    scrollLock = useRef(0)
  const term = query.trim(),
    categories = [...new Set([...DISH_CATEGORIES, ...dishes.map((d) => d.category)])].filter(
      (cat) => dishes.some((d) => d.category === cat)
    )
  const ai = dishes.filter((d) => c.meal?.assistantDishIds?.includes(d.id) || d.source === 'ai')
  const wishes = dishes.filter((d) => Object.values(s.wishes).some((ids) => ids.includes(d.id)))
  const shortcuts = selecting
    ? [
        ...(ai.length ? [{ id: 'ai', label: 'AI 推荐', dishes: ai }] : []),
        ...(wishes.length ? [{ id: 'wishes', label: '大家想吃', dishes: wishes }] : []),
      ]
    : []
  const effectiveSource = shortcuts.some((x) => x.id === source) ? source : 'categories'
  const visible = term
    ? dishes.filter((d) =>
        [d.name, ...d.tags, ...d.ingredients.map((i) => i.name)].some((x) => x.includes(term))
      )
    : effectiveSource === 'categories'
      ? dishes
      : shortcuts.find((x) => x.id === effectiveSource)!.dishes
  const groups =
    term || effectiveSource !== 'categories'
      ? [
          {
            id: 'results',
            label: term
              ? `找到 ${visible.length} 道菜`
              : shortcuts.find((x) => x.id === effectiveSource)?.label || '',
            dishes: visible,
          },
        ]
      : categories.map((cat) => ({
          id: cat,
          label: cat,
          dishes: visible.filter((d) => d.category === cat),
        }))
  const sidebar = !term && categories.length + shortcuts.length > 1
  const people = c.meal ? mealPeople(s, c.meal) : []
  function measure() {
    Taro.nextTick(() => {
      const q = Taro.createSelectorQuery()
      q.select('.catalog-body').boundingClientRect()
      q.selectAll('.catalog-group').boundingClientRect()
      q.select('.catalog-scroll').scrollOffset()
      q.exec((results) => {
        const box = results[0] as { top: number } | undefined
        if (!box) return
        setHeight(Math.max(180, Taro.getWindowInfo().windowHeight - box.top - 8))
        positions.current = ((results[1] || []) as { id: string; top: number }[]).map((r, i) => ({
          id: groups[i]?.id || '',
          top: r.top - box.top + (results[2]?.scrollTop || 0),
        }))
      })
    })
  }
  useEffect(measure, [dishes.map((d) => d.id).join(','), term, effectiveSource])
  useDidShow(measure)
  useEffect(
    () => () => {
      if (writeTimer.current) clearTimeout(writeTimer.current)
    },
    []
  )
  useDidHide(() => {
    if (!term && effectiveSource === 'categories') setSavedScroll(scrollRef.current)
  })
  function changeQuery(value: string) {
    // 搜索重排会先发出归零事件，恢复位置前保持原分类，避免高亮闪回首组。
    scrollLock.current = Date.now() + 500
    if (!query && value) setSavedScroll(scrollRef.current)
    setQuery(value)
    setInto('')
    setScrollTop(value ? 0 : savedScroll)
  }
  function chooseCategory(cat: string) {
    scrollLock.current = Date.now() + 400
    setSource('categories')
    setCategory(cat)
    const index = categories.indexOf(cat)
    setInto('')
    Taro.nextTick(() => setInto('catalog-group-' + index))
  }
  return (
    <View className="catalog">
      <View className="search-box">
        <Icon name="search" className="search-icon" />
        <Input
          value={query}
          placeholder="搜索菜名、食材"
          confirmType="search"
          onInput={(e) => changeQuery(e.detail.value)}
        />
        {query && (
          <Button className="search-clear" onClick={() => changeQuery('')} aria-label="清除搜索">
            <Icon name="x" />
          </Button>
        )}
      </View>
      <View className="catalog-body" style={{ height }}>
        {sidebar && (
          <ScrollView
            scrollY
            className="catalog-sidebar"
            scrollIntoView={
              effectiveSource === 'categories'
                ? 'category-' + Math.max(0, categories.indexOf(category))
                : ''
            }
          >
            {shortcuts.map((item) => (
              <Button
                key={item.id}
                className={'catalog-category ' + (effectiveSource === item.id ? 'active' : '')}
                onClick={() => {
                  setSource(item.id)
                  setInto('')
                  setScrollTop(0)
                }}
              >
                {item.label}
              </Button>
            ))}
            {categories.map((cat, i) => (
              <Button
                id={'category-' + i}
                key={cat}
                className={
                  'catalog-category ' +
                  (effectiveSource === 'categories' && (category === cat || (!category && i === 0))
                    ? 'active'
                    : '')
                }
                onClick={() => chooseCategory(cat)}
              >
                {cat}
              </Button>
            ))}
          </ScrollView>
        )}
        <ScrollView
          scrollY
          className="catalog-scroll"
          scrollTop={scrollTop}
          scrollIntoView={into}
          scrollWithAnimation={false}
          onScroll={(e) => {
            scrollRef.current = e.detail.scrollTop
            if (!term && effectiveSource === 'categories') {
              if (Date.now() > scrollLock.current) {
                const current = [...positions.current]
                  .reverse()
                  .find((x) => x.top <= e.detail.scrollTop + 36)
                if (current && current.id !== category) setCategory(current.id)
              }
              if (writeTimer.current) clearTimeout(writeTimer.current)
              writeTimer.current = setTimeout(() => setSavedScroll(scrollRef.current), 300)
            }
          }}
        >
          {groups.map((group, index) => (
            <View id={'catalog-group-' + index} className="catalog-group" key={group.id}>
              <Text className="catalog-group-title">{group.label}</Text>
              {group.dishes.map((d) => {
                const mine = c.mine.includes(d.id),
                  why = selecting ? conflict(d, people) : ''
                return (
                  <View className="catalog-row" key={d.id}>
                    <View
                      className="catalog-image"
                      onClick={() =>
                        p.go('detail', d.id, { origin: selecting ? 'meal' : 'library' })
                      }
                      aria-role="button"
                      aria-label={`查看${d.name}的配方`}
                    >
                      {d.photo ? (
                        <Image src={photoUrl(d.photo)} mode="aspectFill" />
                      ) : (
                        <Icon name="utensils" />
                      )}
                    </View>
                    <View
                      className="catalog-copy"
                      onClick={() =>
                        p.go('detail', d.id, { origin: selecting ? 'meal' : 'library' })
                      }
                      aria-role="button"
                      aria-label={`查看${d.name}的配方`}
                    >
                      <View>
                        <Text className="catalog-name">{d.name}</Text>
                        <Text className="small-muted">
                          约 {d.minutes} 分钟{d.source === 'ai' ? ' · AI 新菜' : ''}
                        </Text>
                      </View>
                      <View className="catalog-row-bottom">
                        <Text className={why ? 'catalog-conflict' : 'small-muted'}>
                          {why ||
                            (selecting
                              ? `本餐 ${Object.values(c.meal?.selections || {}).filter((ids) => ids.includes(d.id)).length} 人已选`
                              : d.verified
                                ? '已核对配方'
                                : '配方待核对')}
                        </Text>
                        {selecting && c.canChoose && (
                          <Button
                            className={'choose-button ' + (mine ? 'selected' : '')}
                            disabled={c.pending.includes(d.id) || (!!why && !mine)}
                            onClick={(e) => {
                              e.stopPropagation()
                              void c.toggle(d.id)
                            }}
                            aria-label={mine ? '取消选择' : '选择这道菜'}
                          >
                            <Icon name={mine ? 'check-white' : 'plus'} />
                          </Button>
                        )}
                        {!selecting && <WishButton dishId={d.id} className="inline" />}
                      </View>
                    </View>
                  </View>
                )
              })}
            </View>
          ))}
          {!visible.length && (
            <Empty
              title={term ? '没有找到这道菜' : '这里还没有菜谱'}
              description={term ? '换个菜名或食材试试。' : '输入菜名或上传照片，先整理一道菜。'}
              action={
                term
                  ? { label: '清除搜索', onClick: () => changeQuery('') }
                  : { label: '添加菜谱', onClick: () => p.go('capture') }
              }
            />
          )}
          <View className="catalog-bottom-space" />
        </ScrollView>
      </View>
    </View>
  )
}
