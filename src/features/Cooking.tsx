import { useEffect, useState } from 'react'
import { View, Button, ScrollView } from '@tarojs/components'
import Taro, { useDidShow, useDidHide } from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { useScopedState } from '../services/useScopedState'
import { useAssistant } from '../services/useAssistant'
import { canManageMeal } from '../domain'
import { Icon } from '../components/Icon'
import { FoodMotion } from '../components/FoodMotion'
import {
  Banner,
  Button as UiButton,
  EmptyState,
  Token,
  ToggleButton,
  Text,
  Heading,
} from '../components/ui'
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
      <View className="page-content">
        <EmptyState
          title="先确认菜单，再开火"
          actions={
            <UiButton variant="primary" onClick={() => p.go('meal', m?.id)}>
              返回这一餐
            </UiButton>
          }
        />
      </View>
    )
  const d = m.dishes.find((d) => d.id === dishId) || m.dishes[0]
  if (!d)
    return (
      <View className="page-content">
        <EmptyState title="菜单里还没有菜" />
      </View>
    )
  const canFinish = canManageMeal(s, p.session.actorId, m)
  const complete = m.dishes.reduce(
      (sum, d) => sum + d.steps.filter((_, i) => done[d.id + ':' + i]).length,
      0
    ),
    total = m.dishes.reduce((sum, d) => sum + d.steps.length, 0)
  return (
    <View className="page-content has-sticky-bar">
      <View className="page-header">
        <View className="page-header-copy">
          <Heading level={1}>开始做饭</Heading>
          <Text type="supporting">
            {m.name} · {m.servings} 人份
          </Text>
        </View>
        <View className="page-actions">
          <Token>
            {complete}/{total} 步
          </Token>
        </View>
      </View>
      <ScrollView scrollX className="cooking-tabs" enhanced showScrollbar={false}>
        <View className="cooking-tabs-inner">
          {m.dishes.map((dish) => (
            <ToggleButton
              key={dish.id}
              label={dish.name}
              isSelected={dish.id === d.id}
              onClick={() => {
                setDishId(dish.id)
                void Taro.pageScrollTo({ scrollTop: 0 }).catch(() => {})
              }}
            />
          ))}
        </View>
      </ScrollView>
      <View className="cooking-dish">
        <Heading level={3}>{d.name}</Heading>
        {!!d.description && <Text tone="secondary">{d.description}</Text>}
      </View>
      {d.steps.map((step, i) => (
        <Button
          key={i}
          className={'cooking-step ' + (done[d.id + ':' + i] ? 'done' : '')}
          onClick={() => setDone({ ...done, [d.id + ':' + i]: !done[d.id + ':' + i] })}
        >
          <Icon name={done[d.id + ':' + i] ? 'circle-check' : 'check'} />
          <View className="cooking-step-copy">
            <Text type="supporting">第 {i + 1} 步</Text>
            <Text className="cooking-step-text">{step}</Text>
          </View>
        </Button>
      ))}
      {!d.steps.length && <Text tone="secondary">这道菜还没记录做法，按自家习惯来。</Text>}
      <View className="cooking-guide">
        <UiButton
          variant="ghost"
          onClick={() => {
            if (!guideOpen && (!a.task || a.stale) && !a.loading) void a.start()
            setGuideOpen(!guideOpen)
          }}
        >
          <Icon name="sparkles" />
          {guideOpen ? '收起' : '看看'}整餐准备建议
        </UiButton>
        {guideOpen && (
          <View>
            {s.limits?.assistant && s.limits.assistant.limit > 0 && (
              <Text type="supporting">
                今天还能让 AI 整理 {Math.max(0, s.limits.assistant.limit - s.limits.assistant.used)}{' '}
                次
              </Text>
            )}
            {a.loading && <FoodMotion kind="mix" label="小桃正在看整餐怎么准备" />}
            {a.error && (
              <Text type="supporting" tone="error">
                {a.error}
              </Text>
            )}
            <Text tone="secondary">{a.task?.output?.summary}</Text>
            {a.task?.output?.guide?.map((g, i) => (
              <Text className="guide-line" key={i}>
                {m.dishes.find((d) => d.id === g.dishId)?.name} · 第 {g.stepIndex + 1} 步：{g.text}
              </Text>
            ))}
          </View>
        )}
      </View>
      <Banner status="error" title={error} />
      <View className="sticky-bar">
        {canFinish && (
          <UiButton
            variant="primary"
            block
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
          </UiButton>
        )}
        <UiButton variant="ghost" block onClick={() => p.goBackTo('meal')}>
          返回这餐菜单
        </UiButton>
      </View>
    </View>
  )
}
