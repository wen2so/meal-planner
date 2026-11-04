import { useState, useEffect } from 'react'
import { View, Text, Button, Input } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useWeather } from '../services/useWeather'
import { weatherText } from '../services/weather'
import { usePlanner, useSpace } from '../services/context'
import { useScopedState } from '../services/useScopedState'
import { useAssistant } from '../services/useAssistant'
import { day, mealDish, mealPeople, conflict } from '../domain'
import { useMealSelection } from './MealBasket'
import type { Meal, Dish } from '../domain'
import { intentAvoids } from '../domain/assistant'
import type { AssistantInput } from '../domain/assistant'
import { recommend, shortages } from '../domain/recommend'
import { mealSlot } from '../services/format'
import { Icon } from './Icon'
import { FormSheet, Link, Primary, notify } from './ui'

export function MealAssistant({ meal, auto = false }: { meal?: Meal; auto?: boolean }) {
  const p = usePlanner(),
    s = useSpace(),
    selection = useMealSelection()
  const [text, setText] = useScopedState('plan-text:' + (meal?.id || 'new'), '')
  const [intent, setIntent] = useScopedState('plan-intent:' + (meal?.id || 'new'), '')
  const [servings, setServings] = useScopedState('plan-servings', s.members.length)
  const [diners, setDiners] = useScopedState(
    'plan-diners',
    s.members.map((m) => m.id)
  )
  const { weather, ready: weatherReady } = useWeather()
  const autoKey = 'auto-plan:' + p.session.actorId + ':' + s.id + ':' + day(Date.now())
  const [autoToday] = useState(() => {
    if (!auto) return false
    try {
      return Taro.getStorageSync(autoKey) !== 'yes'
    } catch {
      return true
    }
  })
  useEffect(() => {
    if (!auto || !autoToday || !weatherReady) return
    try {
      Taro.setStorageSync(autoKey, 'yes')
    } catch {
      /* 存储失败时仍允许本次自动搭配 */
    }
  }, [auto, autoToday, weatherReady, autoKey])
  const [stockOnly, setStockOnly] = useScopedState('plan-stock-only', false)
  const [avoids, setAvoids] = useScopedState<string[]>('plan-avoids:' + (meal?.id || 'new'), [])
  const [edits, setEdits] = useState<Record<string, Partial<Dish>>>({})
  const [minutes, setMinutes] = useScopedState('plan-minutes', 60)
  const [settings, setSettings] = useState(false),
    [reviewed, setReviewed] = useState<string[]>([]),
    [ruleMode, setRuleMode] = useState(false)
  const [request, setRequest] = useScopedState<{
    variant?: number
    previousTaskId?: string
    swapId?: string
  }>('plan-request:' + (meal?.id || 'new'), {})
  const effectiveDiners = meal?.diners || diners.filter((id) => s.members.some((m) => m.id === id))
  // 坐标只在本机参与规则和天气查询，不随助手请求发送到自建服务。
  const weatherInput = weather
    ? {
        city: weather.city,
        temperature: weather.temperature,
        code: weather.code,
        fetchedAt: weather.fetchedAt,
      }
    : undefined
  const input: AssistantInput = {
    kind: 'meal.plan' as const,
    ...(meal
      ? { mealId: meal.id }
      : {
          diners: effectiveDiners.length ? effectiveDiners : [p.session.actorId],
          servings,
          date: day(Date.now()),
          mealName: mealSlot(),
        }),
    text: intent,
    weather: weatherInput,
    maxMinutes: minutes,
    inventoryOnly: stockOnly,
    avoids,
    ...request,
  }
  const a = useAssistant(input, auto ? autoToday && weatherReady : weatherReady)
  const usable = !ruleMode && a.task?.status === 'done' && !a.stale
  const temporaryPeople = mealPeople(s, {
    diners: effectiveDiners,
    avoids: [...(meal?.avoids || []), ...avoids, ...intentAvoids(intent)],
  })
  const fallback = recommend(s, {
    diners: input.diners || meal!.diners,
    servings: meal?.servings || servings,
    maxMinutes: minutes,
    inventoryOnly: stockOnly,
    light: true,
    excludeRecent: false,
    now: Date.now(),
    weather,
  }).filter((r) => !conflict(r.dish, temporaryPeople))
  const assistantLeft =
    s.limits?.assistant && s.limits.assistant.limit > 0
      ? Math.max(0, s.limits.assistant.limit - s.limits.assistant.used)
      : null
  const shown = ruleMode ? undefined : usable ? a.task : a.previous
  const fallbackAdoptable = !auto || !autoToday
  function loadEdits() {
    const next: Record<string, Partial<Dish>> = {}
    for (const row of shown?.output?.dishes || []) {
      const edited = Taro.getStorageSync(
        `plan-edit:${p.session.actorId}:${s.id}:${shown!.id}:${row.id}`
      )
      if (edited) next[row.id] = edited
    }
    setEdits(next)
  }
  useDidShow(loadEdits)
  useEffect(() => {
    loadEdits()
    setReviewed([])
  }, [shown?.id])
  const rows = ruleMode
    ? fallback.map((r) => ({ id: r.dish.id, reason: r.reasons[0], recipe: undefined }))
    : shown?.output?.dishes
      ? shown.output.dishes
      : usable
        ? a.task!.output?.dishes || []
        : a.error || (!a.loading && !a.task)
          ? fallback.map((r) => ({ id: r.dish.id, reason: r.reasons[0], recipe: undefined }))
          : []
  const editedRows = rows.map((r) =>
    r.recipe && edits[r.id] ? { ...r, recipe: { ...r.recipe, ...edits[r.id] } } : r
  )
  const dishes = editedRows
    .map((r) => (r.recipe ? ({ ...r.recipe, id: r.id } as Dish) : mealDish(s, meal, r.id)))
    .filter((d): d is Dish => !!d)
  const missing = dishes.every((d) => d.ingredients?.every((i) => i.qty > 0))
    ? shortages(s, dishes, meal?.servings || servings, Date.now())
    : null
  async function adopt(onlyId?: string) {
    if (p.busy || a.loading) return
    if (shown && !usable) {
      void notify('这份建议需要更新后再采用')
      return
    }
    const generated = editedRows.filter((r) => r.recipe && (!onlyId || r.id === onlyId))
    const hasConstraints =
      !!(avoids.length || intentAvoids(intent).length || meal?.avoids?.length) ||
      s.members.some(
        (m) =>
          effectiveDiners.includes(m.id) &&
          (m.allergies.length ||
            m.avoids?.length ||
            m.preferences.some((x) => x.startsWith('不吃')))
      )
    if (hasConstraints && generated.some((r) => !reviewed.includes(r.id) && !r.recipe?.verified)) {
      void notify('请展开新菜，核对食材与过敏原')
      return
    }
    try {
      const id = await p.run(
        'meal.applyPlan',
        {
          ...(meal
            ? { mealId: meal.id, revision: meal.revision }
            : { diners: input.diners, servings, date: input.date, name: mealSlot() }),
          ...(usable ? { taskId: a.task!.id } : {}),
          dishIds: onlyId
            ? [...new Set([...(meal ? selection.mine : []), onlyId])]
            : rows.map((r) => r.id),
          avoids: [...avoids, ...intentAvoids(intent)],
          inventoryOnly: stockOnly,
          recipes: generated.map((r) => ({ ...r.recipe, id: r.id })),
          reviewedRecipeIds: [
            ...new Set([
              ...reviewed,
              ...generated.filter((r) => r.recipe?.verified).map((r) => r.id),
            ]),
          ],
          recipeEdits: edits,
        },
        '已加入我的选择，家人也可以继续选菜'
      )
      p.setMealTarget(String(id))
      p.go('meal', String(id))
    } catch {
      /* 保留本次建议和核对输入 */
    }
  }
  return (
    <View className="assistant-panel">
      <View className="row between">
        <View className="icon-text">
          <Icon name="sparkles" />
          <Text className="section-title">
            {usable
              ? `${meal?.name || mealSlot()}这样吃`
              : a.error
                ? '从家中菜谱挑一餐'
                : '帮你安排这一餐'}
          </Text>
        </View>
        <Link onClick={() => setSettings(true)}>调整条件</Link>
      </View>
      <Text className="small-muted">
        {meal?.servings || servings} 人份 · 预计 {minutes} 分钟内 ·{' '}
        {s.members
          .filter((m) => effectiveDiners.includes(m.id))
          .map((m) => m.name)
          .join('、')}
      </Text>
      {weather && (
        <Text className="small-muted">
          {weather.city} {Math.round(weather.temperature)}° {weatherText(weather.code)}，已计入搭配
        </Text>
      )}
      {assistantLeft !== null && (
        <Text className="field-help">今天还可让 AI 整理 {assistantLeft} 次</Text>
      )}
      <View className="assistant-input">
        <Input
          value={text}
          placeholder="想清淡一点，或优先用某种食材…"
          maxlength={4000}
          onInput={(e) => setText(e.detail.value)}
          onConfirm={() => {
            setIntent(text)
            setRequest({ variant: (request.variant || 0) + 1 })
          }}
        />
        <Button
          className="icon-button"
          onClick={() => {
            setIntent(text)
            setRequest({ variant: (request.variant || 0) + 1 })
            setReviewed([])
          }}
        >
          重新搭配
        </Button>
      </View>
      {auto && !autoToday && !a.loading && (
        <Link onClick={() => void a.start({ retry: true })}>让 AI 帮忙搭配这一餐</Link>
      )}
      {a.loading && (
        <View className="assistant-loading">
          <Icon name="sparkles" />
          <Text>正在结合家人的口味和食材准备搭配…</Text>
        </View>
      )}
      {a.error && (
        <View className="assistant-status">
          <Text>{a.error}</Text>
          <Link
            onClick={() => {
              setRuleMode(false)
              void a.start({ retry: true })
            }}
          >
            重试
          </Link>
          <Link onClick={() => setRuleMode(true)}>用规则推荐</Link>
        </View>
      )}
      {usable && <Text className="muted assistant-summary">{a.task?.output?.summary}</Text>}
      {editedRows.map((r) => {
        const d = dishes.find((d) => d.id === r.id)
        if (!d) return null
        return (
          <View className="assistant-dish" key={r.id}>
            <View className="row between">
              <View
                onClick={() => {
                  if (!r.recipe) p.go('detail', r.id)
                }}
              >
                <Text className="item-title">{d.name}</Text>
                <Text className="small-muted">
                  约 {d.minutes} 分钟{r.recipe ? ' · AI 新菜，待核对' : ''}
                </Text>
              </View>
              {usable && (
                <Link
                  onClick={() => {
                    const next = {
                      previousTaskId: a.task!.id,
                      swapId: r.id,
                      variant: (request.variant || 0) + 1,
                    }
                    setRequest(next)
                    setReviewed([])
                    if (auto && !autoToday) void a.start({ ...next, retry: true })
                  }}
                >
                  换一道
                </Link>
              )}
            </View>
            <Text className="small-muted">{r.reason}</Text>
            {r.recipe && (
              <RecipePreview
                dish={d}
                checked={reviewed.includes(r.id) || !!r.recipe?.verified}
                onCheck={() =>
                  setReviewed(
                    reviewed.includes(r.id)
                      ? reviewed.filter((id) => id !== r.id)
                      : [...reviewed, r.id]
                  )
                }
              />
            )}
            {r.recipe && usable && (
              <Link
                onClick={() => {
                  p.setDraft({
                    kind: '菜谱截图',
                    source: 'ai',
                    photo: '',
                    dish: r.recipe!,
                    proposal: { taskId: a.task!.id, recipeId: r.id },
                  })
                  p.go('edit')
                }}
              >
                编辑这份配方
              </Link>
            )}
            {usable && <Link onClick={() => void adopt(r.id)}>加入这餐</Link>}
          </View>
        )
      })}
      {!!rows.length && (
        <View>
          <View className="plan-facts">
            <Text>制作约 {dishes.reduce((sum, d) => sum + (d.minutes || 0), 0)} 分钟</Text>
            <Text>
              {missing === null
                ? '用量待补充'
                : missing.length
                  ? `需补 ${missing.length} 样食材`
                  : '登记的食材已备齐'}
            </Text>
          </View>
          <Primary
            disabled={
              !!a.loading ||
              p.busy ||
              (!!shown && !usable) ||
              (!usable && !a.error && !fallbackAdoptable)
            }
            onClick={() => void adopt()}
          >
            用这份搭配，一起选菜
          </Primary>
          {!!meal && !!selection.mine.length && (
            <Text className="small-muted">采用整份搭配会更新我选的菜，家人的选择保留。</Text>
          )}
          <Link
            onClick={() => {
              const variant = (request.variant || 0) + 1
              setRequest({ variant })
              setReviewed([])
              if (auto && !autoToday) void a.start({ retry: true, variant })
            }}
          >
            换一份搭配
          </Link>
        </View>
      )}
      {!rows.length && !a.loading ? (
        s.dishes.length ? (
          <Link onClick={() => p.goTab('menu')}>去菜谱自己选</Link>
        ) : (
          <View className="assistant-empty">
            <Text className="muted">
              家里还没有菜谱。先记下一道常做的菜，之后的搭配会更有针对性。
            </Text>
            <Primary onClick={() => p.go('capture')}>添加第一道菜</Primary>
          </View>
        )
      ) : null}
      {!!a.task?.output?.checks.length && (
        <Text className="field-help">{a.task.output.checks.slice(0, 2).join('；')}</Text>
      )}
      {settings && (
        <FormSheet
          title="这一餐的条件"
          header={
            !meal ? (
              <View className="filter-row">
                {s.members.map((m) => (
                  <Button
                    key={m.id}
                    className={'filter ' + (diners.includes(m.id) ? 'selected' : '')}
                    onClick={() => {
                      const next = diners.includes(m.id)
                        ? diners.filter((id) => id !== m.id)
                        : [...diners, m.id]
                      if (next.length) setDiners(next)
                    }}
                  >
                    {m.name}
                  </Button>
                ))}
              </View>
            ) : undefined
          }
          fields={[
            {
              key: 'servings',
              label: '准备几人份',
              value: String(meal?.servings || servings),
              type: 'digit',
              required: true,
              validate: (v) => (Number(v) >= 1 && Number(v) <= 20 ? undefined : '份数为 1–20'),
            },
            {
              key: 'stockOnly',
              label: '只用登记的可用库存',
              type: 'boolean',
              value: stockOnly ? 'yes' : 'no',
            },
            {
              key: 'avoids',
              label: '这次追加不吃的食材',
              type: 'tags',
              avoid: true,
              value: avoids.join('、'),
              options: ['香菜', '葱', '姜', '蒜', '辣椒'],
            },
            {
              key: 'minutes',
              label: '希望整餐在几分钟内做好',
              value: String(minutes),
              type: 'number',
              required: true,
              validate: (v) =>
                Number(v) >= 1 && Number(v) <= 300 ? undefined : '时间为 1–300 分钟',
            },
          ]}
          submit="更新搭配"
          onClose={() => setSettings(false)}
          onSubmit={(v) => {
            if (!meal) setServings(Number(v.servings))
            setStockOnly(v.stockOnly === 'yes')
            setAvoids(v.avoids.split('、').filter(Boolean))
            setMinutes(Number(v.minutes))
            setRequest({ variant: (request.variant || 0) + 1 })
            setSettings(false)
          }}
        />
      )}
    </View>
  )
}
function RecipePreview({
  dish,
  checked,
  onCheck,
}: {
  dish: Dish
  checked: boolean
  onCheck: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  return (
    <View>
      <Link onClick={() => setExpanded(!expanded)}>
        {expanded ? '收起配方' : '查看新菜食材与做法'}
      </Link>
      {expanded && (
        <View className="recipe-preview">
          <Text className="muted">
            {dish.ingredients
              ?.map((i) => `${i.name} ${i.qty > 0 ? i.qty + i.unit : '用量待补充'}`)
              .join('、')}
          </Text>
          {dish.steps?.map((step, i) => (
            <Text className="recipe-preview-step" key={i}>
              {i + 1}. {step}
            </Text>
          ))}
          <Text className="small-muted">
            过敏原：{dish.allergens?.join('、') || '未明确登记，请按实际食材核对'}
          </Text>
          <Button className={'review-button ' + (checked ? 'selected' : '')} onClick={onCheck}>
            <Icon name={checked ? 'circle-check' : 'check'} />
            <Text>{checked ? '已核对食材、调味与过敏原' : '确认已核对食材、调味与过敏原'}</Text>
          </Button>
        </View>
      )}
    </View>
  )
}
