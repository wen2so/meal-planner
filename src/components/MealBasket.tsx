import { createContext, PropsWithChildren, useContext, useEffect, useRef, useState } from 'react'
import { View, Text, Button, Image, ScrollView } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { canManageMeal, conflict, mealDish, mealPeople } from '../domain'
import { Icon } from './Icon'
import { Empty, Link, Primary } from './ui'
import { friendlyDate } from '../services/format'
import { photoUrl } from '../services/photos'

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
  async function clearMine() {
    if (!meal || pending.length || p.busy || !canChoose) return
    try {
      await p.run('meal.selection.set', { mealId: meal.id, revision: meal.revision, dishIds: [] })
    } catch {
      /* 输入仍来自服务端已确认状态 */
    }
  }
  return { meal, ids, mine: [...mine], pending, canChoose, toggle, clearMine }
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

/** 菜篮只展示餐次选择，去重菜数和本人选择由同一份状态派生。 */
export function MealBasket() {
  const p = usePlanner(),
    s = useSpace(),
    c = useMealSelection(),
    m = c.meal
  const [open, setOpen] = useState(false),
    [keyboard, setKeyboard] = useState(false),
    [overlay, setOverlay] = useState(false)
  const [finalIds, setFinalIds] = useState<string[] | null>(null),
    [baseRevision, setBaseRevision] = useState(0)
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
    setFinalIds(null)
  }, [m?.id, m?.status])
  if (!m || m.status !== 'collecting' || !['meal', 'detail', 'recommend'].includes(p.screen))
    return null
  const manager = canManageMeal(s, p.session.actorId, m),
    stale = finalIds !== null && baseRevision !== m.revision
  const people = mealPeople(s, m)
  const confirmers = s.members
    .filter((member) => member.role !== 'member' || member.id === m.creatorId)
    .map((member) => member.name)
    .join('、')
  const dishes = c.ids.map((id) => {
    const dish = mealDish(s, m, id)
    return {
      id,
      name: dish?.name || s.dishes.find((d) => d.id === id)?.name || '找不到的菜',
      available: !!dish,
      photo: dish?.photo,
      why: dish ? conflict(dish, people, s.dietOptions) : '菜品已移除，请从最终菜单移除',
    }
  })
  const finalConflicts = finalIds
    ? dishes.filter((d) => finalIds!.includes(d.id) && d.why).map((d) => d.name)
    : []
  function arrange() {
    setFinalIds(c.ids)
    setBaseRevision(m!.revision)
  }
  async function confirmMenu() {
    if (!finalIds || stale || finalConflicts.length) return
    try {
      await p.run(
        'meal.confirm',
        { mealId: m!.id, revision: baseRevision, dishIds: finalIds },
        '菜单已确认'
      )
      setOpen(false)
      p.go('meal', m!.id)
    } catch {
      /* 冲突时清单保持打开，要求对照最新选择 */
    }
  }
  return (
    <View>
      {!open && !keyboard && !overlay && (
        <Button
          className="meal-basket-fab"
          onClick={() => setOpen(true)}
          aria-label={`本餐菜单，共${c.ids.length}道`}
        >
          <View className="basket-bar-icon">
            <Icon name="shopping-basket" />
            <Text className="basket-badge">{c.ids.length}</Text>
          </View>
          <View className="basket-bar-copy">
            <Text className="basket-bar-title">
              {c.ids.length ? `今晚有 ${c.ids.length} 道小期待` : '选几道喜欢的菜'}
            </Text>
          </View>
          <Text className="basket-bar-action">选好了</Text>
        </Button>
      )}
      {open && (
        <View
          className="sheet-mask basket-mask"
          onClick={() => {
            setOpen(false)
            setFinalIds(null)
          }}
        >
          <View className="sheet basket-sheet" onClick={(e) => e.stopPropagation()}>
            <View className="basket-header">
              <View>
                <Text className="section-title">{finalIds ? '整理最终菜单' : '本餐菜单'}</Text>
                <Text className="muted">
                  {friendlyDate(m.date)} · {m.name} · {m.servings} 人份
                </Text>
                <Text className="small-muted">
                  共 {c.ids.length} 道 · 我选 {c.mine.length} 道
                </Text>
              </View>
              <Button
                className="icon-button"
                onClick={() => {
                  setOpen(false)
                  setFinalIds(null)
                }}
                aria-label="关闭菜单"
              >
                <Icon name="x" />
              </Button>
            </View>
            {stale && (
              <View className="basket-warning">
                <Text>家人更新了选择，请核对最新菜单。</Text>
                <Link onClick={arrange}>按最新选择重新整理</Link>
              </View>
            )}
            <ScrollView scrollY className="basket-list">
              {dishes.map((d) => (
                <View className="basket-item" key={d.id}>
                  <View
                    className="basket-item-thumb"
                    onClick={() => {
                      if (!d.available) return
                      setOpen(false)
                      p.go('detail', d.id)
                    }}
                  >
                    {d.photo ? (
                      <Image src={photoUrl(d.photo)} mode="aspectFill" />
                    ) : (
                      <Icon name="utensils" />
                    )}
                  </View>
                  <View
                    className="basket-item-copy"
                    onClick={() => {
                      if (!d.available) return
                      setOpen(false)
                      p.go('detail', d.id)
                    }}
                    aria-role="button"
                    aria-label={`查看${d.name}的配方`}
                  >
                    <Text className="item-title">{d.name}</Text>
                    <Text className={d.why ? 'catalog-conflict' : 'small-muted'}>
                      {d.why ||
                        [
                          ...Object.entries(m.selections)
                            .filter(([id, ids]) => id !== p.session.actorId && ids.includes(d.id))
                            .map(
                              ([id]) => s.members.find((member) => member.id === id)?.name || '家人'
                            ),
                          ...(c.mine.includes(d.id)
                            ? [
                                (s.members.find((member) => member.id === p.session.actorId)
                                  ?.name || '我') + '（我）',
                              ]
                            : []),
                        ].join('、') + ' 选择'}
                    </Text>
                  </View>
                  {finalIds ? (
                    <Button
                      className={'choose-button ' + (finalIds.includes(d.id) ? 'selected' : '')}
                      disabled={!d.available && !finalIds.includes(d.id)}
                      onClick={() =>
                        setFinalIds(
                          finalIds.includes(d.id)
                            ? finalIds.filter((id) => id !== d.id)
                            : [...finalIds, d.id]
                        )
                      }
                      aria-label={finalIds.includes(d.id) ? '从最终菜单移除' : '加入最终菜单'}
                    >
                      <Icon name={finalIds.includes(d.id) ? 'check-white' : 'plus'} />
                    </Button>
                  ) : (
                    c.mine.includes(d.id) &&
                    c.canChoose && (
                      <Link disabled={c.pending.includes(d.id)} onClick={() => void c.toggle(d.id)}>
                        取消选择
                      </Link>
                    )
                  )}
                </View>
              ))}
              {!dishes.length && (
                <Empty title="还没有选菜" description="关上清单，挑几道今天想吃的菜。" />
              )}
            </ScrollView>
            <View className="basket-footer">
              {!finalIds && !!c.mine.length && c.canChoose && (
                <Link
                  className="danger-link"
                  disabled={!!c.pending.length || p.busy}
                  onClick={() => void c.clearMine()}
                >
                  清空我的选择
                </Link>
              )}
              {finalIds && !!finalConflicts.length && (
                <Text className="field-error">
                  {finalConflicts.join('、')} 需要核对，请先移除再确认。
                </Text>
              )}
              {finalIds ? (
                <Primary
                  disabled={
                    stale ||
                    !finalIds.length ||
                    !!finalConflicts.length ||
                    !!c.pending.length ||
                    p.busy
                  }
                  onClick={() => void confirmMenu()}
                >
                  确认这 {finalIds.length} 道菜
                </Primary>
              ) : manager ? (
                <Primary disabled={!c.ids.length || !!c.pending.length} onClick={arrange}>
                  整理菜单
                </Primary>
              ) : (
                <View>
                  <Text className="small-muted">
                    {confirmers || '发起人或管理员'}会整理最终菜单并确认。
                  </Text>
                  <Primary onClick={() => setOpen(false)}>选好了，继续看看</Primary>
                  <Button className="link-button" openType="share">
                    提醒家人来看看
                  </Button>
                </View>
              )}
              {finalIds && <Link onClick={() => setFinalIds(null)}>返回大家的选择</Link>}
            </View>
          </View>
        </View>
      )}
    </View>
  )
}
