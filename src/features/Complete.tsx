import { useState } from 'react'
import { View, Text, Button, Image } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { Primary, Link, NavLink, FormSheet, Empty, Tag } from '../components/ui'
import { Icon } from '../components/Icon'
import { canManageMeal } from '../domain'
import type { Ingredient } from '../domain'
import { requirements } from '../domain/recommend'
import { photoUrl } from '../services/photos'

export function CompletePage() {
  const p = usePlanner(),
    s = useSpace(),
    m = s.meals.find((m) => m.id === p.mealId) || s.meals.find((m) => m.status === 'cooking'),
    [rating, setRating] = useState('很喜欢'),
    [editing, setEditing] = useState<Ingredient | null>(null),
    [actual, setActual] = useState<Record<string, number>>({}),
    [error, setError] = useState('')
  if (!m)
    return (
      <Empty
        title="先选好这一餐，再一起享用"
        action={{ label: '去一起点菜', onClick: () => p.go('meal') }}
      />
    )
  if (m.status === 'collecting')
    return (
      <Empty
        title="先确认今晚菜单"
        description="确认菜单、实际做完后，再核对消耗。"
        action={{ label: '回到一起点菜', onClick: () => p.go('meal', m.id) }}
      />
    )
  const done = m.status === 'completed',
    base = done ? m.consumed || [] : requirements(m.dishes, m.servings),
    key = (i: Ingredient) => i.name + '|' + i.unit,
    allowed = canManageMeal(s, p.session.actorId, m)
  return (
    <View className="page-content">
      <View className="completion-hero">
        <View className="completion-symbol">
          <Icon name={done ? 'circle-check' : 'chef-hat'} />
        </View>
        <Text className="page-title">{done ? '今晚，吃得很开心' : '这一餐，收个尾'}</Text>
        <Text className="muted">
          {m.date} {m.name} · {m.servings} 人份 · {m.dishes.length} 道菜
        </Text>
      </View>
      <View className="card">
        <Text className="item-title">家人一起选，也一起享用</Text>
        <Text className="muted spaced-small">把喜欢留下，下一次更懂你</Text>
      </View>
      <View className="row between">
        <Text className="section-title">{done ? '这次的实际消耗' : '核对实际消耗'}</Text>
        <Tag>{done ? '已记录' : '做完后确认'}</Tag>
      </View>
      <View className="card">
        {base.map((i) => (
          <View className="ingredient-row" key={key(i)}>
            <Text>{i.name}</Text>
            {done ? (
              <Text>
                {i.qty} {i.unit}
              </Text>
            ) : (
              <Link onClick={() => setEditing(i)}>
                <Icon name="pencil" className="inline-icon" />
                {actual[key(i)] ?? i.qty} {i.unit}
              </Link>
            )}
          </View>
        ))}
        {!base.length && <Text className="muted">本次没有登记库存消耗。</Text>}
      </View>
      <Text className="warning-text">
        {done
          ? '已更新库存，再次确认不会重复扣减'
          : '确认实际消耗后才会扣减库存；填 0 表示未使用该食材。'}
      </Text>
      {done ? (
        <View className="card pale">
          <Text className="item-title">这一餐的反馈</Text>
          <Text className="muted spaced-small">{m.feedback || '还没有留下评价'}</Text>
        </View>
      ) : (
        <View>
          <Text className="section-title spaced">这一餐，合不合心意？</Text>
          <View className="rating-row">
            {['很喜欢', '还不错', '想换口味'].map((r) => (
              <Button
                key={r}
                className={'rating-button ' + (rating === r ? 'selected' : '')}
                onClick={() => setRating(r)}
              >
                <Icon
                  name={r === '很喜欢' ? 'heart' : r === '还不错' ? 'smile' : 'rotate-ccw'}
                  className="inline-icon"
                />
                {r}
              </Button>
            ))}
          </View>
        </View>
      )}
      {error && (
        <View className="card warm-card">
          <Text className="warning-text">{error}</Text>
          <Link onClick={() => p.go('shopping', m.id)}>
            <Icon name="shopping-basket" className="inline-icon" />
            登记实际采购，再回来确认
          </Link>
        </View>
      )}
      {done ? (
        <Primary onClick={() => p.go('home')}>返回今天，下次再一起吃</Primary>
      ) : allowed ? (
        <Primary
          disabled={p.busy}
          onClick={async () => {
            try {
              await p.run('meal.complete', {
                mealId: m.id,
                revision: m.revision,
                feedback: rating,
                consumed: base.map((i) => ({ ...i, qty: actual[key(i)] ?? i.qty })),
              })
              setError('')
            } catch (e) {
              setError((e as Error).message)
            }
          }}
        >
          <Icon name="check-white" className="button-icon" />
          确认消耗，完成这一餐
        </Primary>
      ) : (
        <Text className="local-note">请由发起人或管理员确认实际消耗。</Text>
      )}
      <NavLink onClick={() => p.go('meal', m.id)}>回到这次用餐活动</NavLink>
      {editing && (
        <FormSheet
          title={'实际用了多少 · ' + editing.name}
          description={'当前配方单位为 ' + editing.unit + '。只修改实际用量，暂不扣减库存。'}
          fields={[
            {
              key: 'qty',
              label: '实际用量（可为 0）',
              value: String(actual[key(editing)] ?? editing.qty),
              type: 'digit',
              required: true,
            },
          ]}
          submit="保存实际用量"
          onClose={() => setEditing(null)}
          onSubmit={(v) => {
            const qty = Number(v.qty)
            if (!Number.isFinite(qty) || qty < 0 || qty > 100000)
              throw new Error('实际用量须为 0–100000')
            setActual({ ...actual, [key(editing)]: qty })
            setEditing(null)
          }}
        />
      )}
    </View>
  )
}
export function HistoryPage() {
  const p = usePlanner(),
    s = useSpace(),
    meals = s.meals.filter((m) => m.status === 'completed')
  return (
    <View className="page-content">
      <Text className="page-title">一起吃过的日子</Text>
      <Text className="muted">菜名和配方保留当时的版本，回忆不会被后来的编辑覆盖。</Text>
      {meals.length ? (
        meals.map((m) => (
          <View className="card history-card" key={m.id} onClick={() => p.go('complete', m.id)}>
            <View className="row between">
              <Text className="section-title">
                {m.date} · {m.name}
              </Text>
              <Tag>{m.servings} 人份</Tag>
            </View>
            <View className="history-photos">
              {m.dishes.slice(0, 3).map((d) => (
                <Image src={photoUrl(d.photo)} mode="aspectFill" key={d.id} />
              ))}
            </View>
            <Text className="muted">{m.dishes.map((d) => d.name).join('、')}</Text>
            <View className="warning-text icon-text">
              <Icon name="heart-filled" className="inline-icon" />
              <Text>{m.feedback || '留住一餐好滋味'}</Text>
            </View>
          </View>
        ))
      ) : (
        <Empty
          title="第一份用餐回忆，等你记录"
          action={{ label: '发起一餐', onClick: () => p.go('meal') }}
        />
      )}
    </View>
  )
}
