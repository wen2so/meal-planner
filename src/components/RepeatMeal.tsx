import { View, Text, Button, Input } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { useScopedState } from '../services/useScopedState'
import { day, conflict } from '../domain'
import type { Meal } from '../domain'
import { shortages } from '../domain/recommend'
import { friendlyDate } from '../services/format'
import { Icon } from './Icon'
import { Primary, Link } from './ui'

/** 从历史快照预览新餐次；重新选择当前成员，仍由服务端复核配方与禁忌。 */
export function RepeatMeal({ previous }: { previous: Meal }) {
  const p = usePlanner(),
    s = useSpace()
  const [diners, setDiners] = useScopedState(
    'repeat-diners:' + previous.id,
    s.members.map((m) => m.id)
  )
  const [servings, setServings] = useScopedState(
    'repeat-servings:' + previous.id,
    String(s.members.length)
  )
  const [ids, setIds] = useScopedState(
    'repeat-dishes:' + previous.id,
    previous.dishes.map((d) => d.id)
  )
  const people = s.members.filter((m) => diners.includes(m.id)),
    dishes = previous.dishes.filter((d) => ids.includes(d.id))
  const invalid = dishes.some((d) => !!conflict(d, people, s.dietOptions))
  const validAmount = Number(servings) >= 1 && Number(servings) <= 20
  const missing = validAmount ? shortages(s, dishes, Number(servings), Date.now()) : []
  async function repeat() {
    try {
      const id = await p.run(
        'meal.repeat',
        {
          sourceMealId: previous.id,
          sourceRevision: previous.revision,
          name: previous.name,
          date: day(Date.now()),
          diners: people.map((m) => m.id),
          servings: Number(servings),
          dishIds: ids,
        },
        '已安排新的一餐'
      )
      p.setMealTarget(String(id))
      p.go('meal', String(id))
    } catch {
      /* 保留预览及成员选择 */
    }
  }
  return (
    <View>
      <Text className="page-title">再吃这一餐</Text>
      <Text className="muted">
        沿用 {friendlyDate(previous.date)} 的配方，按今天的家人和食材重新安排。
      </Text>
      <Text className="section-title spaced">今天谁一起吃</Text>
      <View className="filter-row">
        {s.members.map((m) => (
          <Button
            key={m.id}
            className={'filter ' + (diners.includes(m.id) ? 'selected' : '')}
            onClick={() => {
              if (m.id !== p.session.actorId)
                setDiners(
                  diners.includes(m.id) ? diners.filter((id) => id !== m.id) : [...diners, m.id]
                )
            }}
          >
            {m.name}
          </Button>
        ))}
      </View>
      <View className="row between spaced-small">
        <Text>准备几人份</Text>
        <Input
          className="inline-amount"
          type="digit"
          cursorSpacing={24}
          adjustPosition
          value={servings}
          onInput={(e) => setServings(e.detail.value)}
        />
      </View>
      <View className="confirmed-menu">
        {previous.dishes.map((d) => {
          const why = conflict(d, people, s.dietOptions),
            selected = ids.includes(d.id)
          return (
            <View className="basket-item" key={d.id}>
              <View className="basket-item-copy">
                <Text className="item-title">{d.name}</Text>
                <Text className="small-muted">{why || `约 ${d.minutes} 分钟`}</Text>
                <Link onClick={() => p.go('detail', d.id, { origin: 'meal', mealId: previous.id })}>
                  查看当时配方
                </Link>
              </View>
              <Button
                className={'choose-button ' + (selected ? 'selected' : '')}
                disabled={!!why && !selected}
                onClick={() => setIds(selected ? ids.filter((id) => id !== d.id) : [...ids, d.id])}
                aria-label={selected ? '取消这道菜' : '选择这道菜'}
              >
                <Icon name={selected ? 'check-white' : 'plus'} />
              </Button>
            </View>
          )
        })}
      </View>
      {invalid && (
        <Text className="field-error">有菜品需要核对或与当前禁忌冲突，可先取消这道菜。</Text>
      )}
      {!validAmount && <Text className="field-error">请填写 1–20 人份。</Text>}
      <Text className="muted">
        共 {dishes.length} 道 · 当前需补 {missing.length} 样食材
      </Text>
      <Primary
        disabled={
          p.busy ||
          invalid ||
          !validAmount ||
          !dishes.length ||
          !people.some((m) => m.id === p.session.actorId)
        }
        onClick={() => void repeat()}
      >
        安排到今天，一起选菜
      </Primary>
    </View>
  )
}
