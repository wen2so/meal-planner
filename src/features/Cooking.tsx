import { useEffect, useState } from 'react'
import { View, Text, Button } from '@tarojs/components'
import Taro, { useDidShow, useDidHide } from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { useScopedState } from '../services/useScopedState'
import { useAssistant } from '../services/useAssistant'
import { canManageMeal } from '../domain'
import { Primary, Link, Empty, ErrorBanner, Tag } from '../components/ui'
import { Icon } from '../components/Icon'
import { FoodMotion } from '../components/FoodMotion'
export function CookingPage() {
  const p = usePlanner(),
    s = useSpace(),
    m = s.meals.find((m) => m.id === p.mealId)
  const [done, setDone] = useScopedState<Record<string, boolean>>(
    'cooking:' + m?.id + ':' + m?.revision,
    {}
  )
  const [dishId, setDishId] = useScopedState('cooking-current:' + m?.id, '')
  const [guideOpen, setGuideOpen] = useState(false)
  const [error, setError] = useState('')
  const a = useAssistant({ kind: 'cooking.guide', mealId: m?.id })
  useEffect(() => {
    if (m?.status === 'cooking') void Taro.setKeepScreenOn({ keepScreenOn: true }).catch(() => {})
    return () => {
      void Taro.setKeepScreenOn({ keepScreenOn: false }).catch(() => {})
    }
  }, [])
  useDidShow(() => {
    if (m?.status === 'cooking') void Taro.setKeepScreenOn({ keepScreenOn: true }).catch(() => {})
  })
  useDidHide(() => {
    void Taro.setKeepScreenOn({ keepScreenOn: false }).catch(() => {})
  })
  if (!m || m.status !== 'cooking')
    return (
      <Empty
        title="先确认菜单，再开火"
        action={{ label: '返回这一餐', onClick: () => p.go('meal', m?.id) }}
      />
    )
  const d = m.dishes.find((d) => d.id === dishId) || m.dishes[0]
  if (!d) return <Empty title="菜单里还没有菜" />
  const canFinish = canManageMeal(s, p.session.actorId, m)
  const complete = m.dishes.reduce(
      (sum, d) => sum + d.steps.filter((_, i) => done[d.id + ':' + i]).length,
      0
    ),
    total = m.dishes.reduce((sum, d) => sum + d.steps.length, 0)
  return (
    <View className="page-content cooking-page has-sticky-actions">
      <View className="row between">
        <Text className="page-title">开始做饭</Text>
        <Tag>
          {complete}/{total} 步
        </Tag>
      </View>
      <Text className="muted">
        {m.name} · {m.servings} 人份
      </Text>
      <View className="filter-row rail">
        {m.dishes.map((dish) => (
          <Button
            className={'filter ' + (dish.id === d.id ? 'selected' : '')}
            key={dish.id}
            onClick={() => {
              setDishId(dish.id)
              void Taro.pageScrollTo({ scrollTop: 0 }).catch(() => {})
            }}
          >
            {dish.name}
          </Button>
        ))}
      </View>
      <View className="cooking-ingredients-box">
        <Text className="section-title">{d.name}</Text>
        {!!d.description && <Text className="muted">{d.description}</Text>}
      </View>
      {d.steps.map((step, i) => (
        <Button
          key={i}
          className={'cooking-step ' + (done[d.id + ':' + i] ? 'done' : '')}
          onClick={() => setDone({ ...done, [d.id + ':' + i]: !done[d.id + ':' + i] })}
        >
          <Icon name={done[d.id + ':' + i] ? 'circle-check' : 'check'} />
          <View>
            <Text className="small-muted">第 {i + 1} 步</Text>
            <Text className="cooking-step-text">{step}</Text>
          </View>
        </Button>
      ))}
      {!d.steps.length && <Text className="muted">这道菜还没记录做法，按自家习惯来。</Text>}
      <View className="cooking-guide">
        <Link
          onClick={() => {
            if (!guideOpen && (!a.task || a.stale) && !a.loading) void a.start()
            setGuideOpen(!guideOpen)
          }}
        >
          <Icon name="sparkles" />
          {guideOpen ? '收起' : '看看'}整餐准备建议
        </Link>
        {guideOpen && (
          <View>
            {s.limits?.assistant && s.limits.assistant.limit > 0 && (
              <Text className="field-help">
                今天还能让 AI 整理 {Math.max(0, s.limits.assistant.limit - s.limits.assistant.used)}{' '}
                次
              </Text>
            )}
            {a.loading && <FoodMotion kind="mix" label="小桃正在看整餐怎么准备" />}
            {a.error && <Text className="small-muted">{a.error}</Text>}
            <Text className="muted">{a.task?.output?.summary}</Text>
            {a.task?.output?.guide?.map((g, i) => (
              <Text className="guide-line" key={i}>
                {m.dishes.find((d) => d.id === g.dishId)?.name} · 第 {g.stepIndex + 1} 步：{g.text}
              </Text>
            ))}
          </View>
        )}
      </View>
      <ErrorBanner message={error} />
      <View className="sticky-actions">
        {canFinish && (
          <Primary
            disabled={p.busy}
            onClick={async () => {
              try {
                setError('')
                await p.run('meal.complete', { mealId: m.id, revision: m.revision })
                p.go('complete', m.id)
              } catch (e) {
                setError((e as Error).message)
              }
            }}
          >
            吃过了
          </Primary>
        )}
        <Link onClick={() => p.goBackTo('meal')}>返回这餐菜单</Link>
      </View>
    </View>
  )
}
