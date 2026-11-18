import { useEffect, useState } from 'react'
import { View, Text, Button, Image } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { MealReviewCard } from '../components/MealReviewCard'
import { DishCatalog } from '../components/DishCatalog'
import { Primary, Link, Empty, FormSheet, Tag, confirm } from '../components/ui'
import { Icon } from '../components/Icon'
import { day, canManageMeal, conflict, mealDishes, mealPeople, selectedIds } from '../domain'
import { friendlyDate, mealSlot } from '../services/format'
import { photoUrl } from '../services/photos'
import { usePageTitle } from '../services/pageTitle'
import { shortages } from '../domain/recommend'
import { defaultDietOptions } from '../domain/diet'
export function MealPage() {
  const p = usePlanner(),
    s = useSpace()
  const active = s.meals
    .filter((m) => ['collecting', 'cooking'].includes(m.status))
    .sort(
      (a, b) =>
        Math.abs(Date.parse(a.date) - Date.now()) - Math.abs(Date.parse(b.date) - Date.now())
    )
  const m = p.mealId ? s.meals.find((m) => m.id === p.mealId) : active[0]
  const [setup, setSetup] = useState(false),
    [creating, setCreating] = useState(false),
    [reviewOpen, setReviewOpen] = useState(false),
    [diners, setDiners] = useState<string[]>([])
  useEffect(() => {
    if (m && !p.mealId) p.setMealTarget(m.id)
  }, [m?.id, p.mealId])
  const mealLabel = m ? `${friendlyDate(m.date)} ${m.name}` : ''
  const title = !m
    ? '一起选菜'
    : m.status === 'collecting'
      ? `一起选菜 · ${mealLabel}`
      : m.status === 'completed'
        ? '这餐吃过了'
        : m.status === 'cancelled'
          ? '这餐已取消'
          : `这一餐 · ${mealLabel}`
  usePageTitle(title)
  const manager = m ? canManageMeal(s, p.session.actorId, m) : true
  const dishes = m ? mealDishes(s, m) : [],
    missing = m ? shortages(s, dishes, m.servings, Date.now()) : [],
    chosen = m ? selectedIds(m).length : 0,
    conflicts =
      m?.status === 'collecting'
        ? dishes
            .map((d) => ({ dish: d, why: conflict(d, mealPeople(s, m), s.dietOptions) }))
            .filter((row) => row.why)
        : []
  function startCreate() {
    setDiners(s.members.map((x) => x.id))
    setCreating(true)
  }
  function openTools() {
    if (!m) return
    const items = [
      ...(manager && m.status === 'collecting' ? ['调整安排'] : []),
      '叫家人一起选',
      '帮我搭配',
      '转盘选菜',
      ...(chosen && s.limits?.review?.limit ? ['看看这餐搭配'] : []),
      ...(manager ? ['取消这餐'] : []),
    ]
    void Taro.showActionSheet({ itemList: items })
      .then(({ tapIndex }) => {
        if (items[tapIndex] === '调整安排') {
          setDiners(m.diners)
          setSetup(true)
        } else if (items[tapIndex] === '叫家人一起选') p.go('settings')
        else if (items[tapIndex] === '帮我搭配') p.go('recommend', m.id)
        else if (items[tapIndex] === '看看这餐搭配') setReviewOpen(true)
        else if (items[tapIndex] === '取消这餐') {
          void confirm('取消这餐', '取消后会留记录，库存数量不变。')
            .then(async (ok) => {
              if (ok) {
                await p.run('meal.cancel', { mealId: m.id })
                p.goTab('home')
              }
            })
            .catch(() => {})
        } else p.go('wheel', m.id)
      })
      .catch(() => {})
  }
  return (
    <View className="page-content catalog-screen">
      <View className="row between catalog-page-heading">
        <Text className="page-title">
          {m?.status === 'collecting' ? '挑几道，大家都喜欢的' : title}
        </Text>
        {m?.status === 'collecting' && (
          <Button className="icon-button" onClick={openTools} aria-label="今晚的安排">
            <Icon name="ellipsis" />
          </Button>
        )}
        {(!m || ['cooking', 'completed', 'cancelled'].includes(m.status)) && (
          <Button className="icon-button" onClick={startCreate}>
            <Icon name="plus" />
            <Text>{m ? '新的一餐' : '自己选菜'}</Text>
          </Button>
        )}
      </View>
      {!m && (
        <Empty
          title="一起安排今天的饭"
          description="让 AI 先搭配，或者自己挑几道想吃的菜。"
          action={{ label: '帮我搭配', onClick: () => p.go('recommend') }}
        />
      )}
      {m && (
        <View>
          {m.status === 'collecting' ? (
            <Button className="meal-context-compact" onClick={openTools}>
              <Text>
                {friendlyDate(m.date)} · {m.name} · {m.servings} 人份
              </Text>
              <Icon name="chevron-down" />
            </Button>
          ) : (
            <View>
              <Text className="muted">
                {friendlyDate(m.date)} · {m.name} · {m.servings} 人份
              </Text>
              {!!active.length && !active.some((a) => a.id === m.id) && (
                <Link onClick={() => p.setMealTarget(active[0].id)}>回到进行中的餐次</Link>
              )}
            </View>
          )}
          {m.date < day(Date.now()) && ['collecting', 'cooking'].includes(m.status) && (
            <View className="inline-warning">
              <Text>原定日期已过，核对一下安排。</Text>
              {manager && m.status === 'collecting' && (
                <Link
                  onClick={() => {
                    setDiners(m.diners)
                    setSetup(true)
                  }}
                >
                  调整日期
                </Link>
              )}
            </View>
          )}
          {m.status === 'collecting' && (
            <Text className="small-muted meal-prompt">想吃哪道就点一下，会加进今晚。</Text>
          )}
          {!!conflicts.length && (
            <View className="inline-warning">
              <Text>
                这些菜和这餐的禁忌冲突：
                {conflicts.map((row) => row.dish.name).join('、')}。
              </Text>
              <Text>取消这些选择，或在定菜单时去掉。</Text>
            </View>
          )}
        </View>
      )}
      {m?.status === 'collecting' ? (
        <DishCatalog
          dishes={[...s.dishes.filter((d) => !d.archived), ...(m.candidates || [])]}
          selecting
        />
      ) : (
        m && (
          <View>
            {m.status === 'cooking' && (
              <View className="meal-next-step">
                <Text className="section-title">
                  {missing.length ? `还差 ${missing.length} 样食材` : '食材都备齐了'}
                </Text>
                <Primary onClick={() => p.go(missing.length ? 'shopping' : 'cooking', m.id)}>
                  {missing.length ? '去采购，备齐食材' : '开始做饭'}
                </Primary>
                {missing.length > 0 && (
                  <Link onClick={() => p.go('cooking', m.id)}>食材已经有了，先看做法</Link>
                )}
                <Link onClick={() => p.go('complete', m.id)}>已经做完，核对消耗</Link>
                {manager && (
                  <Link
                    onClick={async () => {
                      if (await confirm('重新调整菜单', '会回到一起选菜，大家原来的选择都保留。'))
                        await p.run('meal.reopen', { mealId: m.id })
                    }}
                  >
                    调整菜单
                  </Link>
                )}
              </View>
            )}
            <View className="confirmed-menu">
              <View className="row between">
                <Text className="section-title">
                  {m.status === 'completed' ? '当时的菜单' : '菜单已定'}
                </Text>
                <Tag>{dishes.length} 道菜</Tag>
              </View>
              {dishes.map((d) => (
                <Button
                  key={d.id}
                  className="menu-summary-row"
                  onClick={() => p.go('detail', d.id, { origin: 'meal', mealId: m.id })}
                >
                  <View className="menu-thumb">
                    {d.photo ? (
                      <Image src={photoUrl(d.photo)} mode="aspectFill" />
                    ) : (
                      <Icon name="utensils" />
                    )}
                  </View>
                  <Text className="menu-summary-name">{d.name}</Text>
                  <Text className="small-muted">约 {d.minutes} 分钟</Text>
                  <Icon name="chevron-right" />
                </Button>
              ))}
            </View>
            {m.status === 'cooking' && (
              <MealReviewCard
                input={{ mealId: m.id, revision: m.revision }}
                automatic={!!s.aiReviewEnabled}
              />
            )}
            {m.status === 'completed' && (
              <View>
                <Primary onClick={() => p.go('complete', m.id)}>查看这餐的记录</Primary>
                <Link onClick={startCreate}>再安排新的一餐</Link>
              </View>
            )}
            {m.status === 'cancelled' && (
              <Empty
                title="这餐已取消"
                action={{ label: '重新安排', onClick: () => p.go('recommend') }}
              />
            )}
          </View>
        )
      )}
      {m && manager && m.status === 'cooking' && (
        <Link
          className="danger-link"
          onClick={async () => {
            if (await confirm('取消这餐', '取消后会留记录，库存数量不变。')) {
              await p.run('meal.cancel', { mealId: m.id })
              p.goTab('home')
            }
          }}
        >
          取消这餐
        </Link>
      )}
      {(setup || creating) && (
        <FormSheet
          title={creating ? '新的一餐' : '调整这一餐'}
          header={
            <View className="filter-row">
              {s.members.map((member) => (
                <Button
                  className={'filter ' + (diners.includes(member.id) ? 'selected' : '')}
                  key={member.id}
                  onClick={() => {
                    const next = diners.includes(member.id)
                      ? diners.filter((id) => id !== member.id)
                      : [...diners, member.id]
                    if (next.length) setDiners(next)
                  }}
                >
                  {member.name}
                </Button>
              ))}
            </View>
          }
          fields={[
            { key: 'name', label: '餐次', value: creating ? mealSlot() : m?.name, required: true },
            {
              key: 'date',
              label: '日期',
              value: creating ? day(Date.now()) : m?.date,
              type: 'date',
              required: true,
            },
            {
              key: 'servings',
              label: '准备几人份',
              value: String(creating ? s.members.length : m?.servings),
              type: 'digit',
              required: true,
              validate: (v) =>
                Number(v) >= 1 && Number(v) <= 20 ? undefined : '份数要在 1–20 之间',
            },
            ...(!creating
              ? [
                  {
                    key: 'avoids',
                    label: '这餐不吃的食材',
                    type: 'choices' as const,
                    value: m?.avoids?.join('、'),
                    choices: (s.dietOptions || defaultDietOptions()).filter(
                      (item) => item.kind === 'avoid'
                    ),
                    manageChoices: () =>
                      p.go('settings', undefined, { form: 'diet', kind: 'avoid' }),
                  },
                  {
                    key: 'allergies',
                    label: '这餐避开的过敏原',
                    type: 'choices' as const,
                    value: m?.allergies?.join('、'),
                    choices: (s.dietOptions || defaultDietOptions()).filter(
                      (item) => item.kind === 'allergen'
                    ),
                    manageChoices: () =>
                      p.go('settings', undefined, { form: 'diet', kind: 'allergen' }),
                  },
                ]
              : []),
          ]}
          submit={creating ? '开始选菜' : '保存安排'}
          onClose={() => {
            setSetup(false)
            setCreating(false)
          }}
          onSubmit={async (v) => {
            const id = await p.run(creating ? 'meal.create' : 'meal.update', {
              ...(creating ? {} : { mealId: m?.id, revision: m?.revision }),
              ...v,
              servings: Number(v.servings),
              ...(!creating
                ? {
                    avoids: v.avoids.split('、').filter(Boolean),
                    allergies: v.allergies.split('、').filter(Boolean),
                  }
                : {}),
              diners,
            })
            setSetup(false)
            setCreating(false)
            if (creating) {
              p.setMealTarget(String(id))
              p.go('meal', String(id))
            }
          }}
        />
      )}
      {reviewOpen && m && (
        <View className="sheet-mask" onClick={() => setReviewOpen(false)}>
          <View className="sheet review-sheet" onClick={(e) => e.stopPropagation()}>
            <View className="sheet-body">
              <View className="sheet-handle" />
              <View className="row between">
                <Text className="sheet-title">这一餐的搭配</Text>
                <Button
                  className="icon-button close-button"
                  onClick={() => setReviewOpen(false)}
                  aria-label="关闭这餐搭配"
                >
                  <Icon name="x" />
                </Button>
              </View>
              <MealReviewCard input={{ mealId: m.id, revision: m.revision }} />
              <View className="safe-bottom" />
            </View>
          </View>
        </View>
      )}
    </View>
  )
}
