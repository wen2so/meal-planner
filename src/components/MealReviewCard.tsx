import { useEffect, useRef, useState } from 'react'
import { View, Text } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { mealReviewContext } from '../domain/meal-review'
import type { MealReview, ReviewInput } from '../domain/meal-review'
import { stableJson } from '../domain/commands'
import { Link } from './ui'
import { Icon } from './Icon'
import { formatDateTime } from '../services/format'
import { FoodMotion } from './FoodMotion'

/** 只为当前事实展示点评；轮询不生成新任务，返回旧菜单的响应会被忽略。 */
export function MealReviewCard({
  input,
  automatic = false,
}: {
  input: ReviewInput
  automatic?: boolean
}) {
  const p = usePlanner(),
    s = useSpace()
  const [review, setReview] = useState<MealReview>({ status: 'missing' })
  const [expanded, setExpanded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [previous, setPrevious] = useState(false)
  const meal = s.meals.find((m) => m.id === input.mealId)
  let key: string
  try {
    key =
      meal?.status === 'completed'
        ? 'completed:' + meal.id
        : stableJson(mealReviewContext(s, p.session.actorId, input, Date.now()))
  } catch {
    key = stableJson(input)
  }
  const currentKey = useRef(key),
    mounted = useRef(true),
    hadResult = useRef(false),
    statusRef = useRef<MealReview['status']>('missing')
  statusRef.current = review.status
  currentKey.current = key
  const reviewEnabled = !!s.limits?.review && s.limits.review.limit > 0
  const reviewLeft = reviewEnabled
    ? Math.max(0, s.limits!.review!.limit - s.limits!.review!.used)
    : null
  useEffect(() => {
    mounted.current = true
    let alive = true,
      polling = false
    setPrevious(hadResult.current)
    setReview({ status: 'missing' })
    statusRef.current = 'missing'
    setBusy(false)
    async function load() {
      if (polling) return
      polling = true
      try {
        let result = await p.client.reviewMeal(input)
        if (!alive) return
        statusRef.current = result.status
        setReview(result)
        if (result.status === 'done') {
          hadResult.current = true
          setPrevious(false)
        }
      } catch (e) {
        if (alive) {
          setReview({ status: 'failed', message: (e as Error).message })
          statusRef.current = 'failed'
        }
      } finally {
        polling = false
      }
    }
    void load()
    const timer = setInterval(() => {
      if (statusRef.current === 'running') void load()
    }, 2000)
    return () => {
      alive = false
      mounted.current = false
      clearInterval(timer)
    }
  }, [key, automatic])
  async function request() {
    if (busy) return
    setBusy(true)
    const requestedKey = key
    try {
      const result = await p.client.reviewMeal(
        { ...input, retry: review.status === 'failed' },
        true
      )
      if (mounted.current && currentKey.current === requestedKey) {
        setReview(result)
        statusRef.current = result.status
        if (result.status === 'done') {
          hadResult.current = true
          setPrevious(false)
        }
      }
    } catch (e) {
      if (mounted.current && currentKey.current === requestedKey)
        setReview({ status: 'failed', message: (e as Error).message })
    } finally {
      if (mounted.current && currentKey.current === requestedKey) setBusy(false)
    }
  }
  if (!reviewEnabled && review.status !== 'done')
    return (
      <View className="card meal-review-card">
        <Text className="section-title">这一餐的 AI 点评</Text>
        <Text className="small-muted">点评现在用不了，不影响继续点菜和做饭。</Text>
      </View>
    )
  return (
    <View className="card meal-review-card">
      <View className="row between">
        <View className="icon-text">
          <Icon name="sparkles" />
          <Text className="section-title">这一餐的 AI 点评</Text>
        </View>
        {review.status === 'done' && (
          <Link onClick={() => setExpanded(!expanded)}>{expanded ? '收起依据' : '展开依据'}</Link>
        )}
      </View>
      {previous && review.status !== 'done' && (
        <Text className="muted">
          搭配或食材变了，之前的点评不再适用。菜单和用量都还在，点下面的「重新点评」就行。
        </Text>
      )}
      {review.status === 'done' ? (
        <View>
          <Text className="block">{review.summary}</Text>
          {review.suggestions?.map((item, i) => (
            <Text className="block spaced-small" key={i}>
              {item.text}
            </Text>
          ))}
          {!!review.hardChecks?.length && (
            <Text className="warning-text">这餐有菜品和饮食选择冲突，先调整菜单。</Text>
          )}
          {expanded && (
            <View className="spaced-small">
              {review.strengths?.map((text, i) => (
                <Text className="block muted" key={i}>
                  {text}
                </Text>
              ))}
              {review.limitations?.map((text, i) => (
                <Text className="block muted" key={i}>
                  {text}
                </Text>
              ))}
              <Text className="small-muted">
                按 {review.dinersCount} 位成员、{review.servings} 人份和当时的菜单评的；
                {review.createdAt ? formatDateTime(review.createdAt) : ''}
              </Text>
            </View>
          )}
        </View>
      ) : review.status === 'running' ? (
        <FoodMotion kind="table" label="看看这餐搭得怎么样" />
      ) : (
        <Text className="muted">
          {review.message ||
            (meal?.status === 'completed'
              ? '这餐没有保存点评。'
              : 'AI 会看这餐的菜单、大家的饮食偏好、库存和最近吃过的饭，再给出建议。')}
        </Text>
      )}
      {review.status !== 'done' && reviewLeft !== null && (
        <Text className="field-help">
          {reviewLeft > 0 ? `今天还能点评 ${reviewLeft} 次` : '今天的点评次数用完了，明天再看'}
        </Text>
      )}
      {meal?.status !== 'completed' &&
        ['missing', 'failed'].includes(review.status) &&
        reviewLeft !== 0 && (
          <Link onClick={request}>
            {busy
              ? '正在点评…'
              : review.status === 'done'
                ? '再次查看点评'
                : review.status === 'failed'
                  ? '重新点评'
                  : '先看看搭配'}
          </Link>
        )}
    </View>
  )
}
