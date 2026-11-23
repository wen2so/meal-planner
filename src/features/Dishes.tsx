import { useState } from 'react'
import { Button, Image, Text, View } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { DishCatalog } from '../components/DishCatalog'
import { useMealSelection } from '../components/MealBasket'
import { Empty, ErrorBanner, FormSheet, Link, Primary, confirm, notify } from '../components/ui'
import { Icon } from '../components/Icon'
import { canManageMeal, mealDish } from '../domain'
import type { Dish } from '../domain'
import { INPUT_LIMITS as L, stepInputError } from '../domain/validation'
import { addDishToMeal } from '../services/actions'
import { DISH_CATEGORIES } from '../services/constants'
import { usePlanner, useSpace } from '../services/context'
import { friendlyDate } from '../services/format'
import { photoUrl, pickPhoto } from '../services/photos'
import { usePageTitle } from '../services/pageTitle'
import { useAssistant } from '../services/useAssistant'
import { useScopedState } from '../services/useScopedState'

function RecipeSuggestion({
  input,
  onUse,
  onClose,
}: {
  input: { text: string; photo: string }
  onUse: (recipe: Partial<Dish>) => void
  onClose: () => void
}) {
  const task = useAssistant({ kind: 'recipe.simple', ...input }, true)
  const recipe = task.task?.status === 'done' && !task.stale ? task.task.output?.recipe : undefined
  return (
    <View className="recipe-suggestion">
      {task.loading && <Text className="muted">小桃正在写做法…</Text>}
      <ErrorBanner
        message={task.error}
        actionLabel="再试一次"
        onAction={() => void task.refresh()}
      />
      {recipe && (
        <View>
          <Text className="item-title">{recipe.name}</Text>
          <Text className="muted">{recipe.description}</Text>
          {(recipe.steps || []).map((step, index) => (
            <Text className="muted" key={index}>
              {index + 1}. {step}
            </Text>
          ))}
          <Primary onClick={() => onUse(recipe)}>用这份草稿</Primary>
        </View>
      )}
      <Link onClick={onClose}>收起草稿</Link>
    </View>
  )
}

export function DishForm({
  dish,
  initial,
  scope,
  onClose,
  onSaved,
  fullPage,
  onDraft,
}: {
  dish?: Dish
  initial?: Partial<Dish>
  scope?: string
  onClose: () => void
  onSaved?: (id: string) => void
  fullPage?: boolean
  onDraft?: (dish: Partial<Dish>) => void
}) {
  const p = usePlanner()
  const s = useSpace()
  const source = dish || initial
  const draftScope = scope || source?.id || p.draft?.proposal?.recipeId || source?.photo || 'new'
  const [photo, setPhoto, clearPhoto] = useScopedState(
    'recipe-photo:' + draftScope,
    source?.photo || ''
  )
  const [suggestion, setSuggestion] = useState<{ text: string; photo: string } | null>(null)
  const [error, setError] = useState('')
  const categories = [
    ...new Set([
      ...DISH_CATEGORIES,
      '其他',
      ...s.dishes.map((item) => item.category),
      ...(source?.category ? [source.category] : []),
    ]),
  ]
  return (
    <FormSheet
      fullPage={fullPage}
      title={dish ? '编辑菜谱' : '添加菜谱'}
      draftScope={draftScope}
      baseRevision={dish?.revision}
      dirty={photo !== (source?.photo || '')}
      header={
        <View className="row form-photo">
          {photo && <Image className="photo-thumb" mode="aspectFill" src={photoUrl(photo)} />}
          <Link
            onClick={async () => {
              try {
                setPhoto(await pickPhoto())
              } catch (error) {
                void notify((error as Error).message)
              }
            }}
          >
            <Icon name="camera" />
            {photo ? '换图片' : '添加图片'}
          </Link>
          {photo && <Link onClick={() => setPhoto('')}>移除</Link>}
        </View>
      }
      fields={[
        { key: 'name', label: '菜名', value: source?.name, required: true, maxLength: L.name },
        {
          key: 'category',
          label: '类别',
          type: 'select',
          value: source?.category || '其他',
          options: categories,
        },
        {
          key: 'description',
          label: '一句话描述',
          type: 'textarea',
          value: source?.description,
          maxLength: L.description,
        },
        {
          key: 'steps',
          label: '做法（每行一步）',
          type: 'textarea',
          value: source?.steps?.join('\n'),
          maxLength: L.stepText,
          validate: stepInputError,
        },
      ]}
      render={(values, setValues) => (
        <View>
          <ErrorBanner message={error} />
          {suggestion ? (
            <RecipeSuggestion
              input={suggestion}
              onClose={() => setSuggestion(null)}
              onUse={(recipe) => {
                setValues({
                  ...values,
                  name: values.name || recipe.name || '',
                  category:
                    !values.name.trim() && recipe.category && categories.includes(recipe.category)
                      ? recipe.category
                      : values.category,
                  description: recipe.description || '',
                  steps: (recipe.steps || []).join('\n'),
                })
                setSuggestion(null)
              }}
            />
          ) : (
            <Link
              onClick={() => {
                if (!values.name.trim() && !photo) {
                  setError('先填菜名或添加图片')
                  return
                }
                setError('')
                setSuggestion({
                  text: values.name.trim() + '，类别：' + values.category,
                  photo,
                })
              }}
            >
              <Icon name="sparkles" />
              让小桃写描述和做法
            </Link>
          )}
        </View>
      )}
      submit="保存菜谱"
      onClose={onClose}
      onDiscard={() => {
        clearPhoto()
        if (!dish && !scope) p.setDraft(null)
      }}
      onSubmit={async (values) => {
        const data = {
          simple: true as const,
          name: values.name,
          category: values.category || '其他',
          description: values.description,
          steps: (values.steps || '')
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean),
          photo,
        }
        try {
          if (onDraft) onDraft({ ...initial, ...data })
          else {
            const temporary = dish && !s.dishes.some((item) => item.id === dish.id)
            const revision = temporary
              ? s.meals.find((meal) => meal.id === p.mealId)?.revision
              : dish?.revision
            const id = await p.run(
              temporary ? 'meal.recipe.update' : dish ? 'dish.update' : 'dish.create',
              {
                ...data,
                id: dish?.id,
                revision,
                ...(temporary ? { mealId: p.mealId } : {}),
                ...(scope && !dish ? { requestId: scope } : {}),
              },
              '菜谱已保存'
            )
            if (onSaved) onSaved(String(id))
            else onClose()
          }
          clearPhoto()
        } catch (error) {
          setError((error as Error).message)
          throw error
        }
      }}
    />
  )
}

export function MenuPage() {
  const p = usePlanner()
  const space = useSpace()
  return (
    <View className="page-content catalog-screen">
      <View className="row between catalog-page-heading">
        <Text className="page-title">家里的菜谱</Text>
        <Button
          className="catalog-add"
          onClick={() => {
            p.setDraft(null)
            p.go('edit')
          }}
        >
          <Icon name="plus" />
          <Text>添加菜谱</Text>
        </Button>
      </View>
      <DishCatalog dishes={space.dishes.filter((dish) => !dish.archived)} />
    </View>
  )
}

export function DetailPage() {
  const p = usePlanner()
  const s = useSpace()
  const selection = useMealSelection()
  const origin = useRouter().params.origin
  const meal = s.meals.find((item) => item.id === p.mealId)
  const dish =
    origin === 'library'
      ? s.dishes.find((item) => item.id === p.dishId && !item.archived)
      : mealDish(s, meal, p.dishId)
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)
  usePageTitle(dish?.name || '菜谱')
  if (!dish)
    return (
      <Empty
        title="没有找到这道菜"
        action={{ label: '返回菜谱', onClick: () => p.goTab('menu') }}
      />
    )
  const historical = origin !== 'library' && !!meal && meal.status !== 'collecting'
  const temporary = !s.dishes.some((item) => item.id === dish.id)
  const editable =
    !historical && (!temporary || (!!meal && canManageMeal(s, p.session.actorId, meal)))
  async function more() {
    if (!dish) return
    const option = await Taro.showActionSheet({
      itemList: ['编辑菜谱', ...(temporary ? [] : ['删除菜谱'])],
    }).catch(() => null)
    if (option?.tapIndex === 0) {
      p.setDraft(null)
      p.go('edit', dish.id, { origin: origin || 'meal' })
    } else if (
      option?.tapIndex === 1 &&
      (await confirm('删除这道菜？', '这道菜会从菜谱和正在点菜的清单移除。'))
    ) {
      try {
        await p.run('dish.delete', { id: dish.id, revision: dish.revision }, '菜谱已删除')
        p.goBack()
      } catch (error) {
        setError((error as Error).message)
      }
    }
  }
  async function choose() {
    if (!dish || adding) return
    setAdding(true)
    setError('')
    try {
      if (selection.canChoose && selection.meal) await selection.toggle(dish.id)
      else {
        const target = await addDishToMeal(p, s, dish.id)
        if (target) p.go('meal', target.mealId)
      }
    } catch (error) {
      setError((error as Error).message)
    } finally {
      setAdding(false)
    }
  }
  return (
    <View className="page-content detail-page">
      {dish.photo && (
        <Image className="recipe-cover" src={photoUrl(dish.photo)} mode="aspectFill" />
      )}
      <View className="row between">
        <Text className="page-title">{dish.name}</Text>
        {editable && (
          <Button className="icon-button" onClick={() => void more()} aria-label="菜谱操作">
            <Icon name="ellipsis" />
          </Button>
        )}
      </View>
      <Text className="small-muted">{dish.category}</Text>
      {!!dish.description && <Text className="recipe-description">{dish.description}</Text>}
      <View className="row detail-toolbar">
        <Button className="link-button" openType="share">
          <Icon name="share-2-green" />
          <Text>分享菜谱</Text>
        </Button>
        {temporary && meal && (
          <Link
            onClick={() =>
              void p
                .run('dish.collect', { mealId: meal.id, dishId: dish.id }, '已保存到菜谱')
                .catch((error: Error) => setError(error.message))
            }
          >
            存到家里菜谱
          </Link>
        )}
      </View>
      <Text className="section-title spaced">做法</Text>
      {dish.steps.length ? (
        dish.steps.map((step, index) => (
          <View className="step-row" key={index}>
            <Text className="step-no">{index + 1}</Text>
            <Text>{step}</Text>
          </View>
        ))
      ) : (
        <Text className="muted">还没写做法</Text>
      )}
      <ErrorBanner message={error} />
      {!historical && (
        <View className="detail-actions">
          {selection.meal?.status === 'collecting' && (
            <Text className="small-muted">
              {friendlyDate(selection.meal.date)} · {selection.meal.name}
            </Text>
          )}
          <Primary
            disabled={adding || selection.pending.includes(dish.id)}
            onClick={() => void choose()}
          >
            {selection.mine.includes(dish.id) ? '撤回我点的菜' : '点这道菜'}
          </Primary>
        </View>
      )}
    </View>
  )
}
