import { useState, useEffect, useRef } from 'react'
import { View, Text, Button, Image, Input } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useWeather } from '../services/useWeather'
import { weatherText } from '../services/weather'
import { usePlanner, useSpace } from '../services/context'
import { useScopedState } from '../services/useScopedState'
import { useAssistant } from '../services/useAssistant'
import { day, mealDish, mealPeople, conflict, normalizeIngredient } from '../domain'
import { useMealSelection } from './MealBasket'
import type { Meal, Dish } from '../domain'
import { intentAvoids } from '../domain/assistant'
import type { AssistantInput } from '../domain/assistant'
import { recommend, shortages } from '../domain/recommend'
import { mealSlot } from '../services/format'
import { photoUrl } from '../services/photos'
import { Icon } from './Icon'
import { FormSheet, Link, Primary, ErrorBanner, notify } from './ui'
import { defaultDietOptions, reconcileDietSelection } from '../domain/diet'
import { FoodMotion } from './FoodMotion'

export function MealAssistant({ meal, auto = false }: { meal?: Meal; auto?: boolean }) {
  const p = usePlanner(),
    s = useSpace(),
    selection = useMealSelection()
  const [text, setText, clearText] = useScopedState('plan-text:' + (meal?.id || 'new'), '')
  const [intent, setIntent, clearIntent] = useScopedState('plan-intent:' + (meal?.id || 'new'), '')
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
  const [avoids, setAvoids, clearAvoids] = useScopedState<string[]>(
    'plan-avoids:' + (meal?.id || 'new'),
    meal?.avoids || []
  )
  const [allergies, setAllergies, clearAllergies] = useScopedState<string[]>(
    'plan-allergies:' + (meal?.id || 'new'),
    meal?.allergies || []
  )
  const previousOptions = useRef({ spaceId: s.id, options: s.dietOptions || defaultDietOptions() })
  useEffect(() => {
    const current = s.dietOptions || defaultDietOptions()
    if (previousOptions.current.spaceId === s.id) {
      const nextAvoids = reconcileDietSelection(
        avoids,
        previousOptions.current.options,
        current,
        'avoid'
      )
      const nextAllergies = reconcileDietSelection(
        allergies,
        previousOptions.current.options,
        current,
        'allergen'
      )
      if (nextAvoids.join('、') !== avoids.join('、')) setAvoids(nextAvoids)
      if (nextAllergies.join('、') !== allergies.join('、')) setAllergies(nextAllergies)
    }
    previousOptions.current = { spaceId: s.id, options: current }
  }, [s.id, s.revision])
  const [edits, setEdits] = useState<Record<string, Partial<Dish>>>({})
  const [minutes, setMinutes] = useScopedState('plan-minutes', 60)
  const [settings, setSettings] = useState(false),
    [ruleMode, setRuleMode] = useState(false),
    [planError, setPlanError] = useState('')
  const [request, setRequest, clearRequest] = useScopedState<{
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
    allergies,
    ...request,
  }
  const assistantLeft =
    s.limits?.assistant && s.limits.assistant.limit > 0
      ? Math.max(0, s.limits.assistant.limit - s.limits.assistant.used)
      : null
  const noQuota = assistantLeft === 0
  // 额度用尽时不再自动发起；条件变化由 useAssistant 的 key 触发一次请求，避免重复扣额度。
  const a = useAssistant(input, !noQuota && (auto ? autoToday && weatherReady : weatherReady))
  const usable = !ruleMode && a.task?.status === 'done' && !a.stale
  const temporaryPeople = mealPeople(s, {
    diners: effectiveDiners,
    avoids: [...avoids, ...intentAvoids(intent)],
    allergies,
  })
  const fallback = recommend(s, {
    diners: input.diners || meal!.diners,
    servings: meal?.servings || servings,
    maxMinutes: minutes,
    inventoryOnly: stockOnly,
    light: true,
    excludeRecent: false,
    avoids: [...avoids, ...intentAvoids(intent)],
    allergies,
    now: Date.now(),
    weather,
  }).filter((r) => !conflict(r.dish, temporaryPeople, s.dietOptions))
  const shown = ruleMode ? undefined : usable ? a.task : a.previous
  // 过期结果仍展示，但采用会被服务端上下文校验拦下，因此这里给出明确的重新生成动作。
  const staleResult = !!shown && !usable && !ruleMode
  const fallbackAdoptable = ruleMode || noQuota || !auto || !autoToday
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
  useDidShow(() => {
    loadEdits()
    setPlanError('')
  })
  useEffect(() => {
    loadEdits()
    setPlanError('')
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
      void notify('资料已更新，请重新搭配后再采用')
      return
    }
    const generated = editedRows.filter((r) => r.recipe && (!onlyId || r.id === onlyId))
    const incomplete = generated.find((row) => {
      if (!row.recipe?.ingredients?.length) return true
      return row.recipe.ingredients.some((ingredient) => {
        try {
          normalizeIngredient(ingredient)
          return false
        } catch {
          return true
        }
      })
    })
    if (incomplete) {
      setPlanError(
        `「${incomplete.recipe?.name || '新菜'}」的食材用量或单位待补充，请先编辑这份配方。`
      )
      return
    }
    setPlanError('')
    const invalid = dishes.find(
      (dish) => (!onlyId || dish.id === onlyId) && conflict(dish, temporaryPeople, s.dietOptions)
    )
    if (invalid) {
      void notify(invalid.name + '：' + conflict(invalid, temporaryPeople, s.dietOptions))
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
          allergies,
          inventoryOnly: stockOnly,
          recipes: generated.map((r) => ({ ...r.recipe, id: r.id })),
          recipeEdits: edits,
        },
        '已加入我的选择，家人也可以继续选菜'
      )
      clearText()
      clearIntent()
      if (!meal) {
        clearAvoids()
        clearAllergies()
      }
      clearRequest()
      p.setMealTarget(String(id))
      p.go('meal', String(id))
    } catch (error) {
      setPlanError((error as Error).message || '暂时无法采用这份搭配，请检查后重试')
      /* 保留本次建议和核对输入 */
    }
  }
  /** 只重试当前条件；改变条件交给 setRequest 触发唯一一次自动请求。 */
  function retryPlan() {
    if (noQuota) {
      setRuleMode(true)
      void notify('今天的 AI 次数用完了，先从家中菜谱挑一餐')
      return
    }
    setRuleMode(false)
    void a.refresh()
  }
  return (
    <View className="assistant-panel">
      <View className="assistant-heading">
        <View className="assistant-sticker">
          <Icon name="cooking-pot" />
          <View className="assistant-sticker-dot" />
        </View>
        <View className="assistant-heading-copy">
          <Text className="section-title">
            {usable
              ? `${meal?.name || mealSlot()}这样吃`
              : a.error || noQuota
                ? '从菜谱挑一餐'
                : '帮你安排这一餐'}
          </Text>
          <View className="assistant-conditions">
            <Text>
              {meal?.servings || servings}人份 · {minutes}分钟内
            </Text>
            {assistantLeft !== null && (
              <Text>{noQuota ? '· AI用完' : `· AI剩${assistantLeft}次`}</Text>
            )}
          </View>
        </View>
        <Link className="assistant-settings" onClick={() => setSettings(true)}>
          调整
        </Link>
      </View>
      {weather && !auto && (
        <View className="assistant-meta">
          <Text>
            {weather.city} {Math.round(weather.temperature)}° {weatherText(weather.code)}
          </Text>
        </View>
      )}
      <View className="assistant-input-wrap">
        <View className="assistant-input">
          <Input
            value={text}
            placeholder="想吃什么？"
            maxlength={4000}
            onInput={(e) => setText(e.detail.value)}
            onConfirm={() => {
              setIntent(text)
              setRequest({ variant: (request.variant || 0) + 1 })
            }}
          />
          <Button
            className="assistant-input-action"
            disabled={noQuota || a.loading}
            onClick={() => {
              setIntent(text)
              setRequest({ variant: (request.variant || 0) + 1 })
            }}
          >
            <Text>搭配</Text>
          </Button>
        </View>
      </View>
      {auto && !autoToday && !a.loading && !noQuota && !staleResult && !usable && !a.error && (
        <Link onClick={retryPlan}>让 AI 搭配</Link>
      )}
      {a.loading && (
        <View className="assistant-loading">
          <FoodMotion kind="pot" label="正在搭配今晚的小菜单" />
          <Text>
            把家人的口味和冰箱里的新鲜，都考虑进去。
            {a.elapsed > 0 ? ` 已等 ${a.elapsed} 秒` : ''}
          </Text>
          {a.elapsed >= 30 && (
            <Text className="small-muted">
              小桃这会儿想得久一点，可以再等等，或取消后先用规则推荐。
            </Text>
          )}
          <Link onClick={a.cancel}>取消</Link>
        </View>
      )}
      <ErrorBanner
        message={a.error}
        actionLabel={noQuota ? undefined : '重试'}
        onAction={retryPlan}
      />
      <ErrorBanner message={planError} />
      {a.notice && <Text className="field-help">{a.notice}</Text>}
      {a.error && <Link onClick={() => setRuleMode(true)}>用规则推荐</Link>}
      {staleResult && (
        <View className="stale-notice">
          <Text className="stale-notice-text">资料已更新，暂不能采用。</Text>
          <View className="assistant-stale-actions">
            <Primary
              className="assistant-stale-retry"
              disabled={a.loading || noQuota}
              onClick={retryPlan}
            >
              更新搭配
            </Primary>
            <Link onClick={() => setRuleMode(true)}>规则推荐</Link>
          </View>
        </View>
      )}
      {usable && <Text className="muted assistant-summary">{a.task?.output?.summary}</Text>}
      {editedRows.map((r) => {
        const d = dishes.find((d) => d.id === r.id)
        if (!d) return null
        return (
          <View className="assistant-dish" key={r.id}>
            <View className="assistant-dish-header">
              <View
                className="assistant-dish-main"
                onClick={() => {
                  if (!r.recipe) p.go('detail', r.id)
                }}
              >
                <View className="assistant-dish-image">
                  {d.photo ? (
                    <Image src={photoUrl(d.photo)} mode="aspectFill" />
                  ) : (
                    <Icon name="utensils" />
                  )}
                </View>
                <View className="assistant-dish-copy">
                  <Text className="item-title">{d.name}</Text>
                  <Text className="small-muted">
                    约 {d.minutes} 分钟{r.recipe ? ' · AI 新菜' : ''}
                  </Text>
                </View>
              </View>
              {usable && (
                <Link
                  disabled={noQuota}
                  onClick={() => {
                    setRequest({
                      previousTaskId: a.task!.id,
                      swapId: r.id,
                      variant: (request.variant || 0) + 1,
                    })
                  }}
                >
                  换一道
                </Link>
              )}
            </View>
            {!!r.reason && <Text className="small-muted assistant-dish-reason">{r.reason}</Text>}
            {r.recipe && <RecipePreview dish={d} />}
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
            className="assistant-plan-action"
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
          {editedRows.some((r) => r.recipe) && (
            <Text className="small-muted">
              AI 新菜只加入这一餐，想长期保留请到菜品详情点「收藏到家中菜谱」。
            </Text>
          )}
          {!!meal && !!selection.mine.length && (
            <Text className="small-muted">采用整份搭配会更新我选的菜，家人的选择保留。</Text>
          )}
          <Link
            disabled={noQuota}
            onClick={() => {
              setRequest({ variant: (request.variant || 0) + 1 })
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
            <Primary className="assistant-plan-action" onClick={() => p.go('capture')}>
              添加第一道菜
            </Primary>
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
            <View>
              {!meal && (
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
              )}
              <View className="inherited-diet-card">
                <Text className="section-title">已带入家人的选择</Text>
                <Text className="small-muted">
                  过敏原：
                  {[
                    ...new Set(
                      s.members
                        .filter((m) => effectiveDiners.includes(m.id))
                        .flatMap((m) => m.allergies)
                    ),
                  ].join('、') || '没有额外限制'}
                </Text>
                <Text className="small-muted">
                  不吃的食材：
                  {[
                    ...new Set(
                      s.members
                        .filter((m) => effectiveDiners.includes(m.id))
                        .flatMap((m) => m.avoids || [])
                    ),
                  ].join('、') || '没有额外限制'}
                </Text>
                <Text className="small-muted">下面选择的内容只用于这一餐。</Text>
              </View>
            </View>
          }
          fields={[
            {
              key: 'servings',
              label: '准备几人份',
              value: String(meal?.servings || servings),
              type: 'digit',
              required: true,
              help: meal ? '已有餐次的份数请在「这一餐」里调整。' : undefined,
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
              type: 'choices',
              value: avoids.join('、'),
              choices: (s.dietOptions || defaultDietOptions()).filter(
                (item) => item.kind === 'avoid'
              ),
              manageChoices: () => p.go('settings', undefined, { form: 'diet', kind: 'avoid' }),
            },
            {
              key: 'allergies',
              label: '这次追加过敏原',
              type: 'choices',
              value: allergies.join('、'),
              choices: (s.dietOptions || defaultDietOptions()).filter(
                (item) => item.kind === 'allergen'
              ),
              manageChoices: () => p.go('settings', undefined, { form: 'diet', kind: 'allergen' }),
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
            setAllergies(v.allergies.split('、').filter(Boolean))
            setMinutes(Number(v.minutes))
            setRequest({ variant: (request.variant || 0) + 1 })
            setSettings(false)
            if (noQuota) {
              setRuleMode(true)
              void notify('今天的 AI 次数用完了，已按新条件从家中菜谱挑选')
            } else void notify('已按新条件重新搭配，你填的要求都保留了')
          }}
        />
      )}
    </View>
  )
}
function RecipePreview({ dish }: { dish: Dish }) {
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
          <Text className="small-muted">过敏原：{dish.allergens?.join('、') || '暂未标注'}</Text>
        </View>
      )}
    </View>
  )
}
