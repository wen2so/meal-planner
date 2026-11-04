import { DishCatalog } from '../components/DishCatalog'
import { useMealSelection } from '../components/MealBasket'
import { MealTargetPicker } from '../components/MealTargetPicker'
import { useRef, useState } from 'react'
import { useScopedState } from '../services/useScopedState'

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
    draftId =
      !dish && p.draft?.proposal
        ? p.draft.proposal.taskId + ':' + p.draft.proposal.recipeId
        : d?.id || initial?.photo || 'new',
    [photo, setPhoto, clearPhoto] = useScopedState('dish-photo:' + draftId, d?.photo || ''),
    [rows, setRows, clearRows] = useScopedState<IngredientRow[]>('dish-rows:' + draftId, () =>
      rowsOf(d)
    ),
    [rowError, setRowError] = useState(''),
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
      foldAfter={fullPage ? 7 : undefined}
      foldLabel="添加标签（可选）"
      title={dish ? '编辑共享配方' : '录入一道拿手菜'}
      description="食材按标准份数填写用量；不确定的配方保持“待核对”。"
      reviewToken={JSON.stringify(rows)}
      reviewInvalid={rowsChanged}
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
          <Text className="field-label ingredient-heading">食材与用量</Text>
          {rows.map((row, index) => (
            <View className="ingredient-edit-row" key={index}>
              <Input
                className="form-input ingredient-name"
                value={row.name}
                placeholder="食材，如番茄"
                placeholderClass="input-placeholder"
                onInput={(e) => updateRow(index, { name: e.detail.value })}
              />
              <Input
                className="form-input ingredient-qty"
                type="digit"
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
          <Button
            className="link-button"
            onClick={() => setRows((current) => [...current, { name: '', qty: '', unit: 'g' }])}
          >
            <Icon name="plus" className="inline-icon" />
            添加一项食材
          </Button>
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
          validate: stepInputError,
          maxLength: L.stepText,
          counter: (v) => `共 ${v.split('\n').filter((row) => row.trim()).length} 步`,
          value: d?.steps?.join('\n'),
          type: 'textarea',
        },
        {
          key: 'category',
          label: '分类',
          value: d?.category || '家常',
          type: 'select',
          options: categoryOptions,
          required: true,
        },
        {
          key: 'allergens',
          label: '明确含有的过敏原',
          type: 'tags',
          allergen: true,
          options: COMMON_ALLERGENS,
          value: d?.allergens?.join('、'),
          placeholder: '鱼类、乳制品、花生',
          help: '会归入过敏原类别，例如三文鱼记为鱼类。',
        },
        {
          key: 'verified',
          label: '我已核对食材、调味与过敏原',
          value: d?.verified ? 'yes' : 'no',
          type: 'boolean',
          help: '有家人登记了禁忌时，未核对的配方不会参与推荐和点菜。',
        },
        {
          key: 'tags',
          label: '标签',
          type: 'tags',
          options: ['少油', '蔬菜', '高蛋白', '快手菜'],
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
          ingredients = rows.map((row) =>
            normalizeIngredient({
              name: row.name,
              qty: Number(row.qty),
              unit: row.unit,
            })
          )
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
            verified: v.verified === 'yes',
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
            verified: v.verified === 'yes',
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
  const [archived, setArchived] = useState(false)
  const selecting =
    !archived && c.meal?.status === 'collecting' && c.meal.diners.includes(p.session.actorId)
  const dishes = archived
    ? s.dishes.filter((d) => d.archived)
    : [...s.dishes.filter((d) => !d.archived), ...(selecting ? c.meal?.candidates || [] : [])]
  return (
    <View className="page-content catalog-screen">
      <View className="row between catalog-page-heading">
        <Text className="page-title">家中菜谱</Text>
        {!!dishes.length && (
          <Button
            className="icon-button"
            onClick={() => {
              p.setDraft(null)
              p.go('capture')
            }}
          >
            <Icon name="plus" />
            <Text>添加</Text>
          </Button>
        )}
      </View>
      {!archived && <MealTargetPicker />}
      <View className="row between">
        <Text className="small-muted">
          {selecting
            ? '点选后留在这里，随时打开本餐菜单'
            : `${dishes.length} 道菜谱，慢慢收集喜欢的味道`}
        </Text>
        <Link onClick={() => setArchived(!archived)}>{archived ? '返回菜谱' : '已归档'}</Link>
      </View>
      {archived ? (
        <View>
          {dishes.map((d) => (
            <View className="card row between" key={d.id}>
              <Text>{d.name}</Text>
              <Link
                onClick={() =>
                  p.run('dish.restore', { id: d.id, revision: d.revision }, '菜谱已恢复')
                }
              >
                恢复
              </Link>
            </View>
          ))}
          {!dishes.length && <Empty title="还没有归档的菜谱" />}
        </View>
      ) : (
        <DishCatalog dishes={dishes} selecting={!!selecting} />
      )}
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
                itemList: ['编辑菜谱', ...(temporary ? [] : ['归档菜谱'])],
              }).catch(() => null)
              if (!selected) return
              if (selected.tapIndex === 0) p.go('edit', d.id)
              if (
                selected.tapIndex === 1 &&
                (await confirm('归档菜谱', '菜谱会从家中列表收起，用餐记录继续保留。'))
              ) {
                await p.run('dish.archive', { id: d.id, revision: d.revision })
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
        <Tag warm={!d.verified}>{d.verified ? '已人工核对' : '配方待核对'}</Tag>
        <Text className="small-muted">
          过敏原：{d.allergens.join('、') || '未明确登记，请按实际食材核对'}
        </Text>
        {!d.verified && editable && (
          <Link onClick={() => p.go('edit', d.id)}>核对食材与过敏原</Link>
        )}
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
