import { useEffect, useState } from 'react'
import { View, Text, Button } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { Primary, Link, Empty, Tag } from '../components/ui'
import { Icon } from '../components/Icon'
import { friendlyDate } from '../services/format'
import { requirements } from '../domain/recommend'
import { useScopedState } from '../services/useScopedState'

export function CookingPage() {
  const p = usePlanner(),
    s = useSpace(),
    m =
      s.meals.find((m) => m.id === p.mealId && m.status === 'cooking') ||
      s.meals.find((m) => m.status === 'cooking'),
    [done, setDone] = useScopedState<Record<string, boolean>>(
      'cooking:' + m?.id + ':' + m?.revision,
      {}
    )
  useEffect(() => {
    if (!m) return
    try {
      void Promise.resolve(Taro.setKeepScreenOn({ keepScreenOn: true })).catch(() => {})
    } catch {
      /* 部分设备不支持 */
    }
    return () => {
      try {
        void Promise.resolve(Taro.setKeepScreenOn({ keepScreenOn: false })).catch(() => {})
      } catch {
        /* 部分设备不支持 */
      }
    }
  }, [m?.id])
  if (!m)
    return (
      <Empty
        icon="cooking-pot"
        title="还没有在制作的餐次"
        description="先确认菜单，再开始做饭。"
        action={{ label: '回到一起点菜', onClick: () => p.go('meal') }}
      />
    )
  const total = m.dishes.reduce((n, d) => n + d.steps.length, 0),
    complete = m.dishes.reduce(
      (n, d) => n + d.steps.filter((_, i) => done[d.id + ':' + i]).length,
      0
    )
  return (
    <View className="page-content cooking-page">
      <Tag>制作中</Tag>
      <Text className="page-title spaced-small">开火，慢慢来</Text>
      <Text className="muted">
        {friendlyDate(m.date)} · {m.name} · {m.dishes.length} 道 · {m.servings} 人份
      </Text>
      <View className="card pale">
        <View className="row between">
          <Text className="muted">按每道菜的步骤来，先做耗时的，点一下勾掉已完成步骤。</Text>
          {total > 0 && (
            <Tag>
              {complete}/{total} 步
            </Tag>
          )}
        </View>
        <Text className="small-muted">时间只是参考，按自家火候来；勾选进度只保存在本机。</Text>
      </View>
      {m.dishes.map((d) => (
        <View className="card cooking-dish" key={d.id}>
          <View className="row between">
            <Text className="section-title">{d.name}</Text>
            <Tag>{d.minutes} 分钟</Tag>
          </View>
          <Text className="muted cooking-ingredients">
            {requirements([d], m.servings)
              .map((i) => `${i.name} ${i.qty} ${i.unit}`)
              .join(' · ')}
          </Text>
          <Text className="small-muted">
            按本餐 {m.servings} 人份换算；步骤中写明的用量请一起核对。
          </Text>
          {d.steps.length ? (
            d.steps.map((step, index) => {
              const key = d.id + ':' + index,
                checked = !!done[key]
              return (
                <Button
                  key={index}
                  className={'cooking-step ' + (checked ? 'done' : '')}
                  onClick={() => setDone({ ...done, [key]: !checked })}
                >
                  <Icon name={checked ? 'circle-check' : 'check'} className="cooking-step-icon" />
                  <Text>{step}</Text>
                </Button>
              )
            })
          ) : (
            <Text className="muted">这道菜还没有记录做法，按自家习惯来就好。</Text>
          )}
        </View>
      ))}
      <Primary onClick={() => p.go('complete', m.id)}>
        <Icon name="check-white" className="button-icon" />
        做完了，核对食材消耗
      </Primary>
      <Link onClick={() => p.go('meal', m.id)}>回到这一餐</Link>
    </View>
  )
}
