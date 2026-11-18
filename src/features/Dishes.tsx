import { DishCatalog } from '../components/DishCatalog'
import { useMealSelection } from '../components/MealBasket'
import { MealTargetPicker } from '../components/MealTargetPicker'
import { useRef, useState } from 'react'
import { useScopedState } from '../services/useScopedState'
import { newId } from '../services/ids'

import { View, Text, Image, Input, Button, Picker } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { FormSheet, Primary, Link, Tag, Empty, SrOnly, confirm, notify } from '../components/ui'
import { Icon } from '../components/Icon'
import { normalizeIngredient, mealDish, canManageMeal } from '../domain'
import type { Dish, Ingredient } from '../domain'
import { photoUrl, pickPhoto } from '../services/photos'
import { addDishToMeal } from '../services/actions'
import { requirements } from '../domain/recommend'
import { friendlyDate } from '../services/format'
import { usePageTitle } from '../services/pageTitle'
import { COMMON_ALLERGENS, DISH_CATEGORIES, UNITS, splitTags } from '../services/constants'
import { WishButton } from '../components/WishButton'
import { INPUT_LIMITS as L, rangeInputError, stepInputError } from '../domain/validation'
import { defaultDietOptions } from '../domain/diet'

interface IngredientRow {
  name: string
  qty: string
  unit: string
}
function rowsOf(dish?: Partial<Dish>): IngredientRow[] {
  if (!dish?.ingredients?.length) return [{ name: '', qty: '', unit: 'g' }]
  return dish.ingredients.map((i) => ({ name: i.name, qty: String(i.qty), unit: i.unit }))
}
export function DishForm({
  dish,
  onClose,
  initial,
  onSaved,
  fullPage = false,
  onDraft,
}: {
  dish?: Dish
  initial?: Partial<Dish>
  onClose: () => void
  onSaved?: (id: string) => void
  fullPage?: boolean
  onDraft?: (dish: Partial<Dish>) => void
}) {
  const p = usePlanner(),
    s = useSpace(),
    d = dish || initial,
    newDraftId = useRef(newId()),
    draftId =
      !dish && p.draft?.proposal
        ? p.draft.proposal.taskId + ':' + p.draft.proposal.recipeId
        : d?.id || initial?.photo || newDraftId.current,
    [photo, setPhoto, clearPhoto] = useScopedState('dish-photo:' + draftId, d?.photo || ''),
    [rows, setRows, clearRows] = useScopedState<IngredientRow[]>('dish-rows:' + draftId, () =>
      rowsOf(d)
    ),
    [rowError, setRowError] = useState(''),
    [ingredientsOpen, setIngredientsOpen] = useState(true),
    initialRows = useRef(rowsOf(d)),
    categoryOptions = [
      ...new Set([
        ...DISH_CATEGORIES,
        ...s.dishes.filter((x) => !x.archived).map((x) => x.category),
      ]),
    ],
    rowsChanged = JSON.stringify(rows) !== JSON.stringify(initialRows.current)
  function updateRow(index: number, patch: Partial<IngredientRow>) {
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)))
    if (rowError) setRowError('')
  }
  return (
    <FormSheet
      fullPage={fullPage}
      title={dish ? '编辑这道菜' : '记下一道拿手菜'}
      description="写清用量和做法，下次照着做。"
      actions={
        fullPage ? (
          <Button
            className="icon-button"
            aria-label="草稿与更多操作"
            onClick={() => {
              void Taro.showActionSheet({ itemList: ['保存草稿', '从照片整理'] })
                .then(({ tapIndex }) => {
                  if (tapIndex === 0) {
                    void notify('草稿已保存')
                    onClose()
                  } else p.go('capture')
                })
                .catch(() => {})
            }}
          >
            <Icon name="ellipsis" />
          </Button>
        ) : undefined
      }
      draftScope={draftId}
      baseRevision={dish?.revision}
      headerPosition={3}
      dirty={rowsChanged || photo !== (d?.photo || '')}
      header={
        <View>
          <View className="row form-photo">
            {photo && <Image className="photo-thumb" mode="aspectFill" src={photoUrl(photo)} />}
            <View>
              <Link
                onClick={async () => {
                  try {
                    setPhoto(await pickPhoto())
                  } catch (e) {
                    void notify((e as Error).message || '没有选择照片')
                  }
                }}
              >
                <Icon name="camera" className="inline-icon" />
                {photo ? '换一张菜品照片' : '选一张菜品照片'}
              </Link>
              <Text className="small-muted">照片可以不填，保存后还能补</Text>
            </View>
          </View>
          <Button
            className="form-fold-heading"
            onClick={() => setIngredientsOpen(!ingredientsOpen)}
          >
            <Text>食材与用量 · {rows.length} 样</Text>
            <Icon name="chevron-down" />
          </Button>
          {(ingredientsOpen || !!rowError) &&
            rows.map((row, index) => (
              <View className="ingredient-edit-row" key={index}>
                <Input
                  className="form-input ingredient-name"
                  cursorSpacing={24}
                  adjustPosition
                  value={row.name}
                  placeholder="食材，如番茄"
                  placeholderClass="input-placeholder"
                  onInput={(e) => updateRow(index, { name: e.detail.value })}
                />
                <Input
                  className="form-input ingredient-qty"
                  type="digit"
                  cursorSpacing={24}
                  adjustPosition
                  value={row.qty}
                  placeholder="用量"
                  placeholderClass="input-placeholder"
                  onInput={(e) => updateRow(index, { qty: e.detail.value })}
                />
                <Picker
                  mode="selector"
                  range={UNITS}
                  value={Math.max(0, UNITS.indexOf(row.unit))}
                  onChange={(e) => updateRow(index, { unit: UNITS[Number(e.detail.value)] || 'g' })}
                >
                  <View className="form-input ingredient-unit">
                    <Text>{row.unit}</Text>
                    <Icon name="chevron-down" className="picker-arrow" />
                  </View>
                </Picker>
                <Button
                  className="icon-button ingredient-remove"
                  disabled={rows.length <= 1}
                  onClick={() => setRows((current) => current.filter((_, i) => i !== index))}
                >
                  <Icon name="trash-2" className="inline-icon" />
                  <SrOnly>删除这样食材</SrOnly>
                </Button>
              </View>
            ))}
          {(ingredientsOpen || !!rowError) && (
            <Button
              className="link-button"
              onClick={() => setRows((current) => [...current, { name: '', qty: '', unit: 'g' }])}
            >
              <Icon name="plus" className="inline-icon" />
              再加一样食材
            </Button>
          )}
          {rowError && <Text className="field-error">{rowError}</Text>}
        </View>
      }
      fields={[
        { key: 'name', label: '菜品名称', value: d?.name, required: true, maxLength: L.name },
        {
          key: 'servings',
          label: '够几个人吃',
          value: String(d?.servings || 2),
          type: 'digit',
          required: true,
          validate: (v) => rangeInputError(v, 'servings'),
        },
        {
          key: 'minutes',
          label: '大概用时（分钟）',
          value: String(d?.minutes || 20),
          type: 'number',
          required: true,
          validate: (v) => rangeInputError(v, 'minutes'),
        },
        {
          key: 'steps',
          label: '做法（每行一步）',
          collapsible: true,
          validate: stepInputError,
          maxLength: L.stepText,
          counter: (v) => `共 ${v.split('\n').filter((row) => row.trim()).length} 步`,
          value: d?.steps?.join('\n'),
          type: 'textarea',
        },
        {
          key: 'category',
          label: '分类',
          value: d?.category || '荤菜',
          type: 'select',
          options: categoryOptions,
          required: true,
        },
        {
          key: 'allergens',
          label: '含有哪些过敏原',
          type: 'choices',
          choices: (s.dietOptions || defaultDietOptions()).filter(
            (item) => item.kind === 'allergen'
          ),
          manageChoices: () => p.go('settings', undefined, { form: 'diet', kind: 'allergen' }),
          value: d?.allergens?.join('、'),
          help: '照菜里的食材选，可以多选。',
        },
        {
          key: 'tags',
          label: '标签',
          type: 'tags',
          options: [...new Set([...(s.tags || []), ...s.dishes.flatMap((item) => item.tags)])],
          manageChoices: () => p.go('settings', undefined, { form: 'tags' }),
          value: d?.tags?.join('、'),
          placeholder: '快手菜、高蛋白',
          help: '会显示在菜单和搜索里；推荐时也会看少油、蔬菜、蛋白这类词。',
        },
      ]}
      submit={dish ? '保存修改' : '保存到菜单'}
      onClose={onClose}
      onDiscard={() => {
        clearPhoto()
        clearRows()
        if (!dish) p.setDraft(null)
      }}
      onSubmit={async (v) => {
        setRowError('')
        let ingredients: Ingredient[]
        try {
          ingredients = rows.map((row, index) => {
            try {
              return normalizeIngredient({
                name: row.name,
                qty: Number(row.qty),
                unit: row.unit,
              })
            } catch (e) {
              throw new Error(`第 ${index + 1} 样：${(e as Error).message}`)
            }
          })
        } catch (e) {
          setRowError((e as Error).message)
          throw e
        }
        const temporary = dish && !s.dishes.some((item) => item.id === dish.id)
        if (onDraft) {
          onDraft({
            name: v.name,
            category: v.category,
            photo,
            minutes: Number(v.minutes),
            servings: Number(v.servings),
            ingredients,
            steps: v.steps.split('\n').filter(Boolean),
            tags: splitTags(v.tags),
            allergens: splitTags(v.allergens),
            verified: true,
          })
          clearPhoto()
          clearRows()
          return
        }
        const meal = s.meals.find((item) => item.id === p.mealId)
        const result = await p.run(
          temporary ? 'meal.recipe.update' : dish ? 'dish.update' : 'dish.create',
          {
            id: dish?.id,
            revision: temporary ? meal?.revision : dish?.revision,
            ...(temporary ? { mealId: meal?.id } : {}),
            name: v.name,
            category: v.category,
            photo,
            minutes: Number(v.minutes),
            servings: Number(v.servings),
            ingredients,
            steps: v.steps.split('\n').filter(Boolean),
            tags: splitTags(v.tags),
            allergens: splitTags(v.allergens),
            verified: true,
          }
        )
        clearPhoto()
        clearRows()
        if (onSaved) onSaved(String(result))
        else onClose()
        void notify(temporary ? '本餐配方已更新' : '菜谱已保存')
      }}
    />
  )
}
export function MenuPage() {
  const p = usePlanner(),
    s = useSpace(),
    c = useMealSelection()
  const dishes = s.dishes.filter((d) => !d.archived)
  return (
    <View className="page-content catalog-screen">
      <View className="row between catalog-page-heading">
        <View className="catalog-heading-title">
          <View className="catalog-heading-icon">
            <Icon name="book-heart" />
          </View>
          <Text className="page-title">家里的味道</Text>
        </View>
        <View className="catalog-heading-actions">
          {
            <Button
              className="catalog-add"
              onClick={() => {
                p.setDraft(null)
                p.go('capture')
              }}
            >
              <Icon name="plus" />
              <Text>添加菜品</Text>
            </Button>
          }
        </View>
      </View>
      <DishCatalog dishes={dishes} />
    </View>
  )
}
export function DetailPage() {
  const p = usePlanner(),
    s = useSpace(),
    c = useMealSelection(),
    origin = useRouter().params.origin
  const meal = s.meals.find((m) => m.id === p.mealId)
  const d =
    (origin === 'library'
      ? s.dishes.find((d) => d.id === p.dishId && !d.archived)
      : mealDish(s, meal, p.dishId)) || s.dishes.find((d) => d.id === p.dishId && !d.archived)
  usePageTitle(d?.name || '菜品详情')
  if (!d)
    return (
      <Empty
        title="没有找到这道菜"
        action={{ label: '返回菜谱', onClick: () => p.goTab('menu') }}
      />
    )
  const historical = origin !== 'library' && !!meal && meal.status !== 'collecting'
  const temporary = !s.dishes.some((item) => item.id === d.id)
  const editable =
    !historical && (!temporary || (!!meal && canManageMeal(s, p.session.actorId, meal)))
  const mealServings = origin !== 'library' && meal ? meal.servings : 0
  const scaled = mealServings > 0 && d.ingredients.every((item) => item.qty > 0)
  const amounts = scaled ? requirements([d], mealServings) : d.ingredients
  return (
    <View className="page-content detail-page">
      {d.photo && <Image className="recipe-cover" src={photoUrl(d.photo)} mode="aspectFill" />}
      <View className="row between">
        <Text className="page-title">{d.name}</Text>
        {editable && (
          <Button
            className="icon-button"
            onClick={async () => {
              const selected = await Taro.showActionSheet({
                itemList: ['编辑这道菜', ...(temporary ? [] : ['删除这道菜'])],
              }).catch(() => null)
              if (!selected) return
              if (selected.tapIndex === 0) p.go('edit', d.id)
              if (
                selected.tapIndex === 1 &&
                (await confirm(
                  '删除这道菜？',
                  '这道菜会删掉，还没确认的选菜也会移除。以前吃过的记录里，当时的配方还在。'
                ))
              ) {
                await p.run('dish.delete', { id: d.id, revision: d.revision }, '菜谱已删除')
                p.goBack()
              }
            }}
            aria-label="更多操作"
          >
            <Icon name="ellipsis" />
          </Button>
        )}
      </View>
      <Text className="muted">
        约 {d.minutes} 分钟 · 标准 {d.servings} 人份{historical ? ' · 本餐保存的配方' : ''}
      </Text>
      <View className="row detail-toolbar">
        {!temporary && <WishButton dishId={d.id} className="inline" />}
        <Button className="link-button" openType="share">
          <Icon name="share-2-green" />
          分享
        </Button>
        {temporary && (
          <Link
            onClick={() =>
              p.run('dish.collect', { mealId: meal!.id, dishId: d.id }, '已收藏到家中菜谱')
            }
          >
            收藏到家中菜谱
          </Link>
        )}
      </View>
      <View className="recipe-check">
        <Text className="small-muted">过敏原：{d.allergens.join('、') || '暂未标注'}</Text>
      </View>
      <Text className="section-title spaced">食材与用量</Text>
      {!!mealServings && (
        <Text className="small-muted">
          {scaled
            ? `已按本餐 ${mealServings} 人份换算；这道菜原配方是 ${d.servings} 人份。`
            : '有食材没写用量，先按原配方显示。'}
        </Text>
      )}
      {amounts.map((i, index) => (
        <View className="ingredient-row" key={index}>
          <Text>{i.name}</Text>
          <Text>
            {i.qty} {i.unit}
          </Text>
        </View>
      ))}
      <Text className="section-title spaced">做法</Text>
      {d.steps.length ? (
        d.steps.map((step, i) => (
          <View className="step-row" key={i}>
            <Text className="step-no">{i + 1}</Text>
            <Text>{step}</Text>
          </View>
        ))
      ) : (
        <Text className="muted">还没写做法，可以补上。</Text>
      )}
      {!historical && (
        <View className="detail-actions sticky">
          <Text className="small-muted">
            {c.meal?.status === 'collecting'
              ? `加入 ${friendlyDate(c.meal.date)} · ${c.meal.name}`
              : '还没有正在选的餐，加入时会新建一餐或选一餐'}
          </Text>
          <Primary
            disabled={c.pending.includes(d.id)}
            onClick={async () => {
              if (c.canChoose && c.meal) await c.toggle(d.id)
              else await addDishToMeal(p, s, d.id)
            }}
          >
            {c.mine.includes(d.id)
              ? '取消我的选择'
              : c.meal?.status === 'collecting'
                ? '选入这餐'
                : '加入今天的餐'}
          </Primary>
        </View>
      )}
    </View>
  )
}
