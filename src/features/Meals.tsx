import { useState } from 'react'
import { View, Text, Image, Button } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { Primary, Link, NavLink, FormSheet, Tag, Empty, confirm, notify } from '../components/ui'
import { Icon } from '../components/Icon'
import { selectedIds, canManageMeal, day, conflict } from '../domain'
import { photoUrl } from '../services/photos'

export function MealPage() {
  const p = usePlanner(),
    s = useSpace(),
    m =
      s.meals.find((m) => m.id === p.mealId) ||
      s.meals.find((m) => m.status === 'collecting' || m.status === 'cooking'),
    [creating, setCreating] = useState(false),
    [diners, setDiners] = useState(s.members.map((m) => m.id)),
    [onlySelected, setOnlySelected] = useState(false)
  const ids = m ? selectedIds(m) : [],
    mine = m?.selections[p.session.actorId] || [],
    locked = m?.status !== 'collecting',
    manager = !!m && canManageMeal(s, p.session.actorId, m)
  const ds = m
    ? m.status === 'cooking' || m.status === 'completed'
      ? m.dishes
      : s.dishes.filter(
          (d) => (!d.archived || ids.includes(d.id)) && (!onlySelected || ids.includes(d.id))
        )
    : []
  async function choose(id: string) {
    try {
      await p.run('meal.choose', { mealId: m!.id, dishId: id, selected: !mine.includes(id) })
    } catch {
      /* message shown by context */
    }
  }
  return (
    <View className="page-content">
      <View className="row between">
        <Text className="page-title">
          {m?.status === 'completed' ? '这一餐，圆满收尾' : '今晚，一起好好吃'}
        </Text>
        <Button className="icon-button" onClick={() => setCreating(true)}>
          <Icon name="plus" className="inline-icon" />
          发起一餐
        </Button>
      </View>
      <View className="row between">
        <Text className="muted">
          {m ? `${m.date} · ${m.name} · ${m.servings} 人份` : '把家人叫上桌，一起决定吃什么'}
        </Text>
        {m && (
          <Tag warm={m.status === 'cooking'}>
            {
              { collecting: '点菜中', cooking: '制作中', completed: '已完成', cancelled: '已取消' }[
                m.status
              ]
            }
          </Tag>
        )}
      </View>
      {s.meals.filter((x) => x.status === 'collecting' || x.status === 'cooking').length > 1 && (
        <View className="filter-row">
          {s.meals
            .filter((x) => x.status === 'collecting' || x.status === 'cooking')
            .map((x) => (
              <Button
                key={x.id}
                className={'filter ' + (x.id === m?.id ? 'selected' : '')}
                onClick={() => p.go('meal', x.id)}
              >
                {x.date.slice(5)} {x.name}
              </Button>
            ))}
        </View>
      )}
      {!m ? (
        <Empty
          title="发起今天的第一餐"
          description="确定就餐成员，大家分别选择想吃的菜。"
          action={{ label: '发起一餐', onClick: () => setCreating(true) }}
        />
      ) : (
        <View>
          <View className="card">
            <View className="row between">
              <View className="row">
                <View className="avatar-group">
                  {m.diners.map((id) => (
                    <Text className="avatar" key={id}>
                      {s.members.find((x) => x.id === id)?.name.slice(0, 1) || '家'}
                    </Text>
                  ))}
                </View>
                <Text>{m.diners.length} 位家人就餐</Text>
              </View>
              <NavLink onClick={() => p.go('space')}>成员</NavLink>
            </View>
            <Text className="muted spaced-small">
              禁忌：
              {[
                ...new Set(
                  s.members.filter((x) => m.diners.includes(x.id)).flatMap((x) => x.allergies)
                ),
              ].join('、') || '未设置明确禁忌'}
            </Text>
          </View>
          <View className="row between">
            <Text className="section-title">大家想吃这些</Text>
            {!locked && <NavLink onClick={() => p.go('wheel', m.id)}>转盘帮我选</NavLink>}
          </View>
          {!locked && (
            <View className="filter-row">
              {['全部菜品', '已选菜品'].map((label, i) => (
                <Button
                  key={label}
                  className={'filter ' + (onlySelected === (i === 1) ? 'selected' : '')}
                  onClick={() => setOnlySelected(i === 1)}
                >
                  {label}
                </Button>
              ))}
            </View>
          )}
          {ds.length ? (
            ds.map((d) => {
              const picked = ids.includes(d.id),
                votes = Object.values(m.selections).filter((v) => v.includes(d.id)).length,
                why = conflict(
                  d,
                  s.members.filter((x) => m.diners.includes(x.id))
                )
              return (
                <View className="meal-dish card row between" key={d.id}>
                  <Image
                    src={photoUrl(d.photo)}
                    className="meal-thumb"
                    mode="aspectFill"
                    onClick={() => p.go('detail', d.id)}
                  />
                  <View className="meal-dish-copy" onClick={() => p.go('detail', d.id)}>
                    <Text className="item-title">{d.name}</Text>
                    <Text className="muted">
                      {d.minutes} 分钟 · {votes} 人想吃
                    </Text>
                    <Tag warm={!!why}>{why || d.category}</Tag>
                  </View>
                  {!locked && (
                    <Button
                      className={'choose-button ' + (mine.includes(d.id) ? 'selected' : '')}
                      onClick={() => choose(d.id)}
                    >
                      <Icon
                        name={mine.includes(d.id) ? 'check-white' : 'plus'}
                        className="choose-icon"
                      />
                    </Button>
                  )}
                  {locked && picked && <Icon name="check" className="selected-mark" />}
                </View>
              )
            })
          ) : (
            <Empty
              title={onlySelected ? '还没有人选菜' : '先收集几道拿手菜'}
              action={{ label: '去共享菜单', onClick: () => p.go('menu') }}
            />
          )}
          <Text className="local-note">
            已选 {locked ? m.dishes.length : ids.length} 道 · 确认菜单时不会扣减库存
          </Text>
          {manager && m.status === 'collecting' && (
            <Primary
              disabled={p.busy}
              onClick={async () => {
                if (
                  await confirm(
                    '确认今晚菜单',
                    `共 ${ids.length} 道菜。确认后进入制作状态，实际消耗在做完后核对。`
                  )
                ) {
                  try {
                    await p.run('meal.confirm', { mealId: m.id, revision: m.revision })
                  } catch {
                    p.refresh()
                  }
                }
              }}
            >
              <Icon name="check-white" className="button-icon" />
              确认今晚菜单
            </Primary>
          )}
          {m.status === 'cooking' && (
            <View>
              <Primary onClick={() => p.go('complete', m.id)}>
                <Icon name="utensils-white" className="button-icon" />
                做完了，核对食材消耗
              </Primary>
              <NavLink onClick={() => p.go('shopping', m.id)}>查看这餐的采购清单</NavLink>
              {manager && (
                <Link
                  onClick={async () => {
                    if (await confirm('调整菜单', '将回到点菜状态，库存保持不变。'))
                      await p.run('meal.reopen', { mealId: m.id })
                  }}
                >
                  调整菜单
                </Link>
              )}
            </View>
          )}
          {m.status === 'completed' && (
            <Primary onClick={() => p.go('complete', m.id)}>查看用餐记录</Primary>
          )}
          {manager && ['collecting', 'cooking'].includes(m.status) && (
            <Link
              onClick={async () => {
                if (await confirm('取消这餐', '用餐活动会标记为取消，不会扣减库存。')) {
                  await p.run('meal.cancel', { mealId: m.id })
                  p.go('home')
                }
              }}
            >
              取消这次用餐
            </Link>
          )}
        </View>
      )}
      <NavLink onClick={() => p.go('history')}>查看以前一起吃过的饭</NavLink>
      {creating && (
        <FormSheet
          title="发起一餐"
          header={
            <View>
              <Text className="field-label">谁一起吃？</Text>
              <View className="filter-row">
                {s.members.map((x) => (
                  <Button
                    key={x.id}
                    className={'filter ' + (diners.includes(x.id) ? 'selected' : '')}
                    onClick={() =>
                      setDiners(
                        diners.includes(x.id)
                          ? diners.filter((id) => id !== x.id)
                          : [...diners, x.id]
                      )
                    }
                  >
                    {x.name}
                  </Button>
                ))}
              </View>
            </View>
          }
          fields={[
            { key: 'name', label: '餐次名称', value: '晚餐', required: true },
            {
              key: 'date',
              label: '用餐日期（YYYY-MM-DD）',
              value: day(Date.now()),
              required: true,
            },
            {
              key: 'servings',
              label: '准备几人份',
              value: String(diners.length || 1),
              type: 'digit',
              required: true,
            },
          ]}
          submit="邀请大家一起点菜"
          onClose={() => setCreating(false)}
          onSubmit={async (v) => {
            const id = await p.run('meal.create', { ...v, servings: Number(v.servings), diners })
            setCreating(false)
            p.go('meal', String(id))
            void notify('餐次已创建，分别选择想吃的菜吧')
          }}
        />
      )}
    </View>
  )
}
