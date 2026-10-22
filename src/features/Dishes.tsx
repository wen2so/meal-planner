import { useRef, useState } from 'react'
import { useScopedState } from '../services/useScopedState'

import { View, Text, Image, Input, Button, Picker } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import {
  FormSheet,
  Primary,
  Link,
  NavLink,
  Tag,
  Empty,
  SrOnly,
  confirm,
  notify,
} from '../components/ui'
import { Icon } from '../components/Icon'
import { normalizeIngredient } from '../domain'
import type { Dish, Ingredient } from '../domain'
import { photoUrl, pickPhoto } from '../services/photos'
import { addDishToMeal, collectingMealFor } from '../services/actions'
import { COMMON_ALLERGENS, DISH_CATEGORIES, UNITS, splitTags } from '../services/constants'
import { WishButton, wishCount } from '../components/WishButton'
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
}: {
  dish?: Dish
  initial?: Partial<Dish>
  onClose: () => void
  onSaved?: (id: string) => void
}) {
  const p = usePlanner(),
    s = useSpace(),
    d = dish || initial,
    [photo, setPhoto, clearPhoto] = useScopedState(
      'dish-photo:' + (d?.id || initial?.photo || 'new'),
      d?.photo || ''
    ),
    [rows, setRows, clearRows] = useScopedState<IngredientRow[]>(
      'dish-rows:' + (d?.id || initial?.photo || 'new'),
      () => rowsOf(d)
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
      title={dish ? '编辑共享配方' : '录入一道拿手菜'}
      description="食材按标准份数填写用量；不确定的配方保持“待核对”。"
      reviewToken={JSON.stringify(rows)}
      reviewInvalid={rowsChanged}
      draftScope={d?.id || initial?.photo || 'new'}
      baseRevision={dish?.revision}
      headerPosition={2}
      dirty={rowsChanged || photo !== (d?.photo || '')}
      header={
        <View>
          <View className="row form-photo">
            <Image className="photo-thumb" mode="aspectFill" src={photoUrl(photo)} />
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
              <Text className="small-muted">未选择时使用示意图</Text>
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
                <View className="form-input ingredient-unit">{row.unit}</View>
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
          key: 'steps',
          label: '做法（每行一步）',
          validate: stepInputError,
          maxLength: L.stepText,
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
          key: 'minutes',
          label: '预计时间（分钟）',
          value: String(d?.minutes || 20),
          type: 'number',
          required: true,
          validate: (v) => rangeInputError(v, 'minutes'),
        },
        {
          key: 'tags',
          label: '标签',
          type: 'tags',
          value: d?.tags?.join('、'),
          placeholder: '快手菜、高蛋白',
        },
        {
          key: 'allergens',
          label: '明确含有的过敏原',
          type: 'tags',
          allergen: true,
          options: COMMON_ALLERGENS,
          value: d?.allergens?.join('、'),
          placeholder: '鱼类、乳制品、花生',
        },
        {
          key: 'verified',
          label: '我已核对食材、调味与过敏原',
          value: d?.verified ? 'yes' : 'no',
          type: 'boolean',
          help: '有家人登记了禁忌时，未核对的配方不会参与推荐和点菜。',
        },
      ]}
      submit={dish ? '保存共享配方' : '确认保存到共享菜单'}
      onClose={() => {
        clearPhoto()
        clearRows()
        onClose()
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
        const result = await p.run(dish ? 'dish.update' : 'dish.create', {
          id: dish?.id,
          revision: dish?.revision,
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
        onClose()
        onSaved?.(String(result))
        void notify('菜品已保存到共享菜单')
      }}
    />
  )
}
export function MenuPage() {
  const p = usePlanner(),
    s = useSpace(),
    [category, setCategory] = useScopedState('menu-category', '全部'),
    [search, setSearch] = useScopedState('menu-search', ''),
    [adding, setAdding] = useState(false),
    wishes = s.wishes[p.session.actorId] || []
  const query = search.trim(),
    categories = [
      '全部',
      ...new Set(s.dishes.filter((d) => !d.archived).map((d) => d.category)),
      '我的想吃',
      '已归档',
    ],
    dishes = s.dishes.filter(
      (d) =>
        !!d.archived === (category === '已归档') &&
        (category === '全部' ||
          category === '已归档' ||
          (category === '我的想吃' ? wishes.includes(d.id) : d.category === category)) &&
        (!query ||
          d.name.includes(query) ||
          d.tags.some((t) => t.includes(query)) ||
          d.ingredients.some((i) => i.name.includes(query)))
    )
  async function addDish() {
    const result = await Taro.showActionSheet({
      itemList: ['拍照或从相册选择', '手动录入'],
    }).catch(() => null)
    if (!result) return
    if (result.tapIndex === 0) p.go('capture')
    else setAdding(true)
  }
  return (
    <View className="page-content">
      <View className="row between">
        <View>
          <Text className="page-title">我们家的拿手菜</Text>
          <Text className="muted">
            {s.dishes.filter((d) => !d.archived).length} 道收藏 · {s.members.length} 人一起打理
          </Text>
        </View>
        <Button className="square-add" onClick={() => void addDish()}>
          <Icon name="plus-white" />
          <SrOnly>添加菜品</SrOnly>
        </Button>
      </View>
      <View className="search-box">
        <Icon name="search" className="search-icon" />
        <Input
          placeholder="找菜名、食材或标签"
          value={search}
          confirmType="search"
          placeholderClass="input-placeholder"
          onInput={(e) => setSearch(e.detail.value)}
        />
        {search && (
          <Button className="search-clear" onClick={() => setSearch('')}>
            <Icon name="x" />
            <SrOnly>清除搜索</SrOnly>
          </Button>
        )}
      </View>
      <View className="filter-row">
        {categories.map((c) => (
          <Button
            key={c}
            className={'filter ' + (category === c ? 'selected' : '')}
            onClick={() => setCategory(c)}
          >
            {c}
          </Button>
        ))}
      </View>
      {dishes.length ? (
        <View className="dish-grid">
          {dishes.map((d) => {
            const count = wishCount(s.wishes, d.id)
            return (
              <View className="dish-card" key={d.id}>
                <View className="dish-photo-wrap" onClick={() => p.go('detail', d.id)}>
                  <Image src={photoUrl(d.photo)} className="dish-photo" mode="aspectFill" />
                  {!d.photo && <Text className="image-note">示意图</Text>}
                </View>
                {d.archived ? (
                  <Link
                    onClick={() =>
                      p.run('dish.restore', { id: d.id, revision: d.revision }, '菜品已恢复')
                    }
                  >
                    恢复菜品
                  </Link>
                ) : (
                  <WishButton dishId={d.id} />
                )}
                <View className="dish-copy" onClick={() => p.go('detail', d.id)}>
                  <Text className="dish-name">{d.name}</Text>
                  <View className="row between">
                    <View className="small-muted icon-text">
                      <Icon name="clock" className="inline-icon" />
                      <Text>{d.minutes} 分钟</Text>
                    </View>
                    <Text className="small-muted">
                      {s.members.find((m) => m.id === d.creatorId)?.name || '家人'}的拿手菜
                    </Text>
                  </View>
                  <View className="tag-row">
                    <Tag>{d.tags[0] || d.category}</Tag>
                    {count > 0 && <Tag warm>{count} 人想吃</Tag>}
                  </View>
                </View>
              </View>
            )
          })}
        </View>
      ) : (
        <Empty
          title={query || category !== '全部' ? '没有符合条件的菜品' : '把第一道拿手菜放进来'}
          description={
            query || category !== '全部'
              ? `没有找到包含“${query}”的菜品，换个菜名、食材或标签试试。`
              : '自己录入，也可以从示例照片开始体验。'
          }
          action={
            query || category !== '全部'
              ? {
                  label: '清除筛选',
                  onClick: () => {
                    setSearch('')
                    setCategory('全部')
                  },
                }
              : { label: '添加一道菜', onClick: () => void addDish() }
          }
        />
      )}
      {dishes.length > 0 && (
        <Link onClick={() => void addDish()}>
          <Icon name="plus" className="inline-icon" />
          添加菜品
        </Link>
      )}
      {adding && <DishForm onClose={() => setAdding(false)} />}
    </View>
  )
}
export function DetailPage() {
  const p = usePlanner(),
    s = useSpace(),
    d = s.dishes.find((d) => d.id === p.dishId),
    [editing, setEditing] = useState(false)
  if (!d || d.archived)
    return (
      <Empty
        icon="circle-alert"
        title="菜品不存在或已归档"
        action={{ label: '回到共享菜单', onClick: () => p.goTab('menu') }}
      />
    )
  const target = collectingMealFor(s, p.session.actorId, p.mealId),
    count = wishCount(s.wishes, d.id)
  return (
    <View>
      <View className="detail-hero-wrap">
        <Image className="detail-hero" src={photoUrl(d.photo)} mode="aspectFill" />
        {!d.photo && <Text className="image-note">示意图</Text>}
      </View>
      <View className="page-content detail-body">
        <View className="row between">
          <Text className="page-title">{d.name}</Text>
          <View className="row detail-actions">
            <Button className="icon-button" openType="share">
              <Icon name="share-2-green" className="inline-icon" />
              分享
            </Button>
            <WishButton dishId={d.id} className="inline" />
          </View>
        </View>
        <Text className="muted">
          {s.members.find((m) => m.id === d.creatorId)?.name || '家人'}贡献的拿手菜 · {d.servings}{' '}
          人份标准配方
          {count > 0 ? ` · ${count} 人想吃` : ''}
        </Text>
        <View className="tag-list">
          <Tag>{d.minutes} 分钟</Tag>
          {d.tags.map((t) => (
            <Tag key={t}>{t}</Tag>
          ))}
        </View>
        <View className="row between">
          <Text className="section-title">准备这些食材</Text>
          <NavLink onClick={() => setEditing(true)}>编辑配方</NavLink>
        </View>
        {d.ingredients.map((i, n) => (
          <View className="ingredient-row" key={n}>
            <Text>{i.name}</Text>
            <Text>
              {i.qty} {i.unit}
            </Text>
          </View>
        ))}
        <Text className="warning-text">
          {d.verified ? '人工核对配方' : '配方待核对'} ·{' '}
          {d.allergens.length ? '含' + d.allergens.join('、') : '过敏原信息以实际食材为准'}
        </Text>
        <Text className="section-title spaced">简单几步，开饭</Text>
        {d.steps.length ? (
          d.steps.map((step, i) => (
            <View key={i} className="step-row">
              <Text className="step-no">{String(i + 1).padStart(2, '0')}</Text>
              <Text>{step}</Text>
            </View>
          ))
        ) : (
          <Text className="muted">还没有记录做法，补上我们家的版本吧。</Text>
        )}
        <Primary
          onClick={async () => {
            try {
              const added = await addDishToMeal(p, s, d.id)
              if (!added) return
              void notify(added.created ? '已发起一餐' : '已加入今晚菜单')
            } catch (e) {
              void notify((e as Error).message)
            }
          }}
        >
          <Icon name="plus-white" className="button-icon" />
          {target ? '加入今晚菜单' : '发起一餐并加入'}
        </Primary>
        <Link
          onClick={async () => {
            if (await confirm('归档菜品', '菜品将从菜单隐藏，历史用餐记录会保留。')) {
              await p.run('dish.archive', { id: d.id, revision: d.revision }, '菜品已归档')
              p.goTab('menu')
            }
          }}
        >
          <Icon name="archive" className="inline-icon" />
          归档这道菜
        </Link>
      </View>
      {editing && <DishForm dish={d} onClose={() => setEditing(false)} />}
    </View>
  )
}
