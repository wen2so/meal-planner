import { useEffect, useState } from 'react'
import { View, Text, Button } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { MealReviewCard } from '../components/MealReviewCard'
import { DishCatalog } from '../components/DishCatalog'
import { MealTargetPicker } from '../components/MealTargetPicker'
import { Primary, Link, Empty, FormSheet, Tag, confirm } from '../components/ui'
import { Icon } from '../components/Icon'
import { day, canManageMeal, mealDishes } from '../domain'
import { friendlyDate, mealSlot } from '../services/format'
import { shortages } from '../domain/recommend'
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
    [diners, setDiners] = useState<string[]>([])
  useEffect(() => {
    if (m && !p.mealId) p.setMealTarget(m.id)
  }, [m?.id, p.mealId])
  const manager = m ? canManageMeal(s, p.session.actorId, m) : true
  const dishes = m ? mealDishes(s, m) : [],
    missing = m ? shortages(s, dishes, m.servings, Date.now()) : []
  return (
    <View className="page-content catalog-screen">
      <View className="row between catalog-page-heading">
        <Text className="page-title">
          {m?.status === 'collecting'
            ? '一起选菜'
            : m?.status === 'completed'
              ? '这餐吃过了'
              : '这一餐'}
        </Text>
        {(!m || m.status === 'cooking') && (
          <Button
            className="icon-button"
            onClick={() => {
              setDiners(s.members.map((x) => x.id))
              setCreating(true)
            }}
          >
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
            <MealTargetPicker />
          ) : (
            <Text className="muted">
              {friendlyDate(m.date)} · {m.name} · {m.servings} 人份
            </Text>
          )}
          {m.date < day(Date.now()) && ['collecting', 'cooking'].includes(m.status) && (
            <View className="inline-warning">
              <Text>原定日期已过，请核对安排。</Text>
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
            <View className="meal-tools">
              <Button className="link-button" openType="share">
                <Icon name="share-2-green" />
                叫家人一起选
              </Button>
              <Link onClick={() => p.go('recommend', m.id)}>AI 帮我搭配</Link>
              {manager && (
                <Link
                  onClick={() => {
                    setDiners(m.diners)
                    setSetup(true)
                  }}
                >
                  调整安排
                </Link>
              )}
              <Link onClick={() => p.go('wheel', m.id)}>转盘</Link>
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
                  <Text>{d.name}</Text>
                  <Text className="small-muted">约 {d.minutes} 分钟</Text>
                  <Icon name="chevron-right" />
                </Button>
              ))}
            </View>
            {m.status === 'cooking' && (
              <View>
                <Text className="muted spaced-small">
                  {missing.length ? `还需补 ${missing.length} 样食材` : '登记的食材已备齐'}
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
                      if (await confirm('重新调整菜单', '将回到一起选菜，大家原来的选择会保留。'))
                        await p.run('meal.reopen', { mealId: m.id })
                    }}
                  >
                    调整菜单
                  </Link>
                )}
              </View>
            )}
            {m.status === 'cooking' && (
              <MealReviewCard
                input={{ mealId: m.id, revision: m.revision }}
                automatic={!!s.aiReviewEnabled}
              />
            )}
            {m.status === 'completed' && (
              <Primary onClick={() => p.go('complete', m.id)}>查看这餐的记录</Primary>
            )}
            {m.status === 'cancelled' && (
              <Empty
                title="这次用餐已取消"
                action={{ label: '重新安排', onClick: () => p.go('recommend') }}
              />
            )}
          </View>
        )
      )}
      {m && manager && ['collecting', 'cooking'].includes(m.status) && (
        <Link
          className="danger-link"
          onClick={async () => {
            if (await confirm('取消这餐', '取消后保留记录，食材库存保持当前数量。')) {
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
              validate: (v) => (Number(v) >= 1 && Number(v) <= 20 ? undefined : '份数为 1–20'),
            },
            ...(!creating
              ? [
                  {
                    key: 'avoids',
                    label: '这餐不吃的食材',
                    type: 'tags' as const,
                    avoid: true,
                    value: m?.avoids?.join('、'),
                    options: ['香菜', '葱', '姜', '蒜', '辣椒'],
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
              ...(!creating ? { avoids: v.avoids.split('、').filter(Boolean) } : {}),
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
    </View>
  )
}
