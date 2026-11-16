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
      title={dish ? '编辑共享配方' : '录入一道拿手菜'}
      description="慢慢写，留住家里的味道。"
      actions={
        fullPage ? (
          <Button
            className="icon-button"
            aria-label="草稿与更多操作"
            onClick={() => {
              void Taro.showActionSheet({ itemList: ['保存草稿', '从照片整理'] })
                .then(({ tapIndex }) => {
                  if (tapIndex === 0) {
                    void notify('草稿已保留')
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
                    void notify((e as Error).message || '未选择图片')
                  }
                }}
              >
                <Icon name="camera" className="inline-icon" />
                {photo ? '换一张菜品照片' : '选择自己的菜品照片'}
              </Link>
              <Text className="small-muted">照片可选，保存后也能补充</Text>
            </View>
          </View>
          <Button
            className="form-fold-heading"
            onClick={() => setIngredientsOpen(!ingredientsOpen)}
          >
            <Text>食材与用量 · {rows.length} 项</Text>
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
                  <SrOnly>删除这项食材</SrOnly>
                </Button>
              </View>
            ))}
          {(ingredientsOpen || !!rowError) && (
            <Button
              className="link-button"
              onClick={() => setRows((current) => [...current, { name: '', qty: '', unit: 'g' }])}
            >
              <Icon name="plus" className="inline-icon" />
              添加一项食材
            </Button>
          )}
          {rowError && <Text className="field-error">{rowError}</Text>}
        </View>
      }
      fields={[
        { key: 'name', label: '菜品名称', value: d?.name, required: true, maxLength: L.name },
        {
          key: 'servings',
          label: '标准份数（人）',
          value: String(d?.servings || 2),
          type: 'digit',
          required: true,
          validate: (v) => rangeInputError(v, 'servings'),
        },
        {
          key: 'minutes',
          label: '预计时间（分钟）',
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
          label: '明确含有的过敏原',
          type: 'choices',
          choices: (s.dietOptions || defaultDietOptions()).filter(
            (item) => item.kind === 'allergen'
          ),
          manageChoices: () => p.go('settings', undefined, { form: 'diet', kind: 'allergen' }),
          value: d?.allergens?.join('、'),
          help: '按这道菜的食材选择，可多选。',
        },
        {
          key: 'tags',
          label: '标签',
          type: 'tags',
          options: [...new Set([...(s.tags || []), ...s.dishes.flatMap((item) => item.tags)])],
          manageChoices: () => p.go('settings', undefined, { form: 'tags' }),
          value: d?.tags?.join('、'),
          placeholder: '快手菜、高蛋白',
          help: '会显示在菜单和搜索里；少油、蔬菜、蛋白等词也会被推荐参考。',
        },
      ]}
      submit={dish ? '保存共享配方' : '确认保存到共享菜单'}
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
              throw new Error(`第 ${index + 1} 项：${(e as Error).message}`)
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
              <Text>添加</Text>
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
        title="菜谱暂时找不到了"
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
                itemList: ['编辑菜谱', ...(temporary ? [] : ['删除菜谱'])],
              }).catch(() => null)
              if (!selected) return
              if (selected.tapIndex === 0) p.go('edit', d.id)
              if (
                selected.tapIndex === 1 &&
                (await confirm(
                  '删除这道菜？',
                  '菜品和当前未确认的选择会移除，历史用餐记录保留当时的配方。'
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
            ? `已按本餐 ${mealServings} 人份换算；配方标准为 ${d.servings} 人份。`
            : '这份配方有食材用量待补充，先按标准配方显示。'}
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
        <Text className="muted">还没记录做法，可以补上家里的版本。</Text>
      )}
      {!historical && (
        <View className="detail-actions sticky">
          <Text className="small-muted">
            {c.meal?.status === 'collecting'
              ? `加入 ${friendlyDate(c.meal.date)} · ${c.meal.name}`
              : '还没有进行中的餐次，加入时会新建或选择一餐'}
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
