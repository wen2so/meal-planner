import { createContext, PropsWithChildren, useContext, useEffect, useRef, useState } from 'react'
import { View, Text, Button, ScrollView } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { canManageMeal, conflict, mealDish, mealPeople } from '../domain'
import { Icon } from './Icon'
import { Empty, ErrorBanner, Link, Primary } from './ui'
import { friendlyDate } from '../services/format'

function useController() {
  const p = usePlanner(),
    s = useSpace(),
    meal = s.meals.find((m) => m.id === p.mealId)
  const [optimistic, setOptimistic] = useState<Record<string, boolean>>({})
  const [pending, setPending] = useState<string[]>([]),
    locks = useRef(new Set<string>())
  const scope = s.id + ':' + meal?.id,
    currentScope = useRef(scope)
  currentScope.current = scope
  useEffect(() => {
    setOptimistic({})
    setPending([])
    locks.current.clear()
  }, [scope])
  const mine = new Set(meal?.selections[p.session.actorId] || [])
  Object.entries(optimistic).forEach(([id, selected]) =>
    selected ? mine.add(id) : mine.delete(id)
  )
  const ids = [
    ...new Set([
      ...(meal
        ? Object.entries(meal.selections)
            .filter(([id]) => id !== p.session.actorId)
            .flatMap(([, ids]) => ids)
        : []),
      ...mine,
    ]),
  ]
  const canChoose =
    !!meal && meal.status === 'collecting' && meal.diners.includes(p.session.actorId)
  async function toggle(id: string) {
    if (!meal || !canChoose || locks.current.has(id)) return
    const key = scope,
      selected = !mine.has(id)
    locks.current.add(id)
    setPending([...locks.current])
    setOptimistic((o) => ({ ...o, [id]: selected }))
    try {
      await p.run('meal.choose', { mealId: meal.id, dishId: id, selected })
    } catch {
      /* run 已提示，保留其他行的操作 */
    } finally {
      if (currentScope.current === key) {
        locks.current.delete(id)
        setPending([...locks.current])
        setOptimistic((o) => {
          const next = { ...o }
          delete next[id]
          return next
        })
      }
    }
  }
  function choosers(id: string) {
    return s.members
      .filter((member) =>
        member.id === p.session.actorId ? mine.has(id) : meal?.selections[member.id]?.includes(id)
      )
      .map((member) => (member.id === p.session.actorId ? '我' : member.name))
  }
  return { meal, ids, mine: [...mine], pending, canChoose, toggle, choosers }
}
type Selection = ReturnType<typeof useController>
const SelectionContext = createContext<Selection | null>(null)
export function MealSelectionProvider({ children }: PropsWithChildren) {
  const value = useController()
  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>
}
export function useMealSelection() {
  const c = useContext(SelectionContext)
  if (!c) throw new Error('缺少选菜上下文')
  return c
}

/** The same selection list is visible to everyone. The host can exclude items before confirming. */
export function MealBasket() {
  const p = usePlanner()
  const s = useSpace()
  const c = useMealSelection()
  const meal = c.meal
  const [open, setOpen] = useState(false)
  const [keyboard, setKeyboard] = useState(false)
  const [overlay, setOverlay] = useState(false)
  const [excluded, setExcluded] = useState<string[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    const listener = ({ height }: { height: number }) => setKeyboard(height > 0)
    const overlayListener = (visible: boolean) => setOverlay(visible)
    Taro.onKeyboardHeightChange(listener)
    Taro.eventCenter.on('planner:overlay', overlayListener)
    return () => {
      Taro.offKeyboardHeightChange(listener)
      Taro.eventCenter.off('planner:overlay', overlayListener)
    }
  }, [])
  useEffect(() => {
    setOpen(false)
    setExcluded([])
    setError('')
  }, [s.id, meal?.id, meal?.status])
  if (!meal || meal.status !== 'collecting' || !['meal', 'detail', 'recommend'].includes(p.screen))
    return null
  const manager = canManageMeal(s, p.session.actorId, meal)
  const people = mealPeople(s, meal)
  const rows = c.ids.map((id) => {
    const dish = mealDish(s, meal, id)
    return {
      id,
      dish,
      reason: dish ? conflict(dish, people, s.dietOptions) : '这道菜已经移除',
      choosers: c.choosers(id),
    }
  })
  const final = rows.filter((row) => !excluded.includes(row.id))
  const blocked = final.some((row) => row.reason)
  function close() {
    setOpen(false)
    setExcluded([])
    setError('')
  }
  async function confirmMenu() {
    if (!meal || c.pending.length || !final.length || blocked) return
    setError('')
    try {
      await p.run(
        'meal.confirm',
        { mealId: meal.id, revision: meal.revision, dishIds: final.map((row) => row.id) },
        '菜单定好了'
      )
      close()
      if (p.screen !== 'meal') p.goBackTo('meal')
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const sharing = p.screen === 'meal'
  return (
    <View>
      {!open && !keyboard && !overlay && (
        <Button
          className="meal-basket-fab"
          onClick={() => setOpen(true)}
          aria-label={'本餐菜单，共' + c.ids.length + '道菜'}
        >
          <View className="basket-bar-icon">
            <Icon name="shopping-basket" />
            <Text className="basket-badge">{c.ids.length}</Text>
          </View>
          <View className="basket-bar-copy">
            <Text className="basket-bar-title">已选 {c.ids.length} 道菜</Text>
          </View>
          <Text className="basket-bar-action">查看菜单</Text>
        </Button>
      )}
      {open && (
        <View className="sheet-mask basket-mask" onClick={close}>
          <View className="sheet basket-sheet" onClick={(event) => event.stopPropagation()}>
            <View className="row between basket-header">
              <View>
                <Text className="section-title">本餐菜单</Text>
                <Text className="small-muted">
                  {friendlyDate(meal.date)} · {meal.name}
                </Text>
              </View>
              <Button className="icon-button" onClick={close} aria-label="关闭菜单">
                <Icon name="x" />
              </Button>
            </View>
            <ScrollView scrollY className="basket-list">
              {rows.map((row) => {
                const omitted = excluded.includes(row.id)
                return (
                  <View
                    className={'basket-dish pantry-row ' + (omitted ? 'menu-omitted' : '')}
                    key={row.id}
                  >
                    <View className="basket-dish-copy">
                      <Text className="item-title">{row.dish?.name || '这道菜已经移除'}</Text>
                      <Text className="small-muted">
                        {omitted ? '本餐不做' : row.choosers.join('、') + ' 想吃'}
                      </Text>
                      {!omitted && !!row.reason && (
                        <Text className="field-error">{row.reason}</Text>
                      )}
                    </View>
                    {manager ? (
                      <Link
                        onClick={() =>
                          setExcluded((old) =>
                            omitted ? old.filter((id) => id !== row.id) : [...old, row.id]
                          )
                        }
                      >
                        {omitted ? '加回来' : '移出本餐'}
                      </Link>
                    ) : (
                      c.mine.includes(row.id) && (
                        <Link
                          disabled={c.pending.includes(row.id)}
                          onClick={() => void c.toggle(row.id)}
                        >
                          撤回我点的
                        </Link>
                      )
                    )}
                  </View>
                )
              })}
              {!rows.length && (
                <Empty title="还没有人点菜" description="点一下菜名旁的加号，这里就能看到。" />
              )}
            </ScrollView>
            <View className="basket-footer">
              <ErrorBanner message={error} />
              {manager ? (
                <Primary
                  disabled={!final.length || blocked || !!c.pending.length || p.busy}
                  onClick={() => void confirmMenu()}
                >
                  就吃这些（{final.length} 道）
                </Primary>
              ) : (
                <Primary onClick={close}>继续点菜</Primary>
              )}
              {sharing && (
                <Button className="link-button" openType="share">
                  分享给家人
                </Button>
              )}
            </View>
          </View>
        </View>
      )}
    </View>
  )
}
