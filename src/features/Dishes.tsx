import { useState } from 'react'
import { View, Text, Image, Input, Button } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { FormSheet, Primary, Link, NavLink, Tag, Empty, confirm, notify } from '../components/ui'
import { Icon } from '../components/Icon'
import { parseIngredients } from '../domain'
import type { Dish } from '../domain'
import { photoUrl, pickPhoto } from '../services/photos'
import { addDishToMeal } from '../services/actions'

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
    d = dish || initial,
    [photo, setPhoto] = useState(d?.photo || '')
  return (
    <FormSheet
      title={dish ? '编辑共享配方' : '录入一道拿手菜'}
      description="食材每行一项，按标准份数填写用量；不确定的配方保持“待核对”。"
      header={
        <View className="row form-photo">
          <Image className="photo-thumb" mode="aspectFill" src={photoUrl(photo)} />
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
            选择自己的菜品照片
          </Link>
        </View>
      }
      fields={[
        { key: 'name', label: '菜品名称', value: d?.name, required: true },
        { key: 'category', label: '分类', value: d?.category || '家常', required: true },
        {
          key: 'minutes',
          label: '预计时间（分钟）',
          value: String(d?.minutes || 20),
          type: 'number',
          required: true,
        },
        {
          key: 'servings',
          label: '标准份数（人）',
          value: String(d?.servings || 2),
          type: 'digit',
          required: true,
        },
        {
          key: 'ingredients',
          label: '食材与用量',
          value: d?.ingredients?.map((i) => `${i.name} ${i.qty} ${i.unit}`).join('\n'),
          type: 'textarea',
          placeholder: '三文鱼 300 g\n时蔬 200 g\n柠檬 0.5 个',
          required: true,
        },
        { key: 'steps', label: '做法（每行一步）', value: d?.steps?.join('\n'), type: 'textarea' },
        {
          key: 'tags',
          label: '标签（顿号分隔）',
          value: d?.tags?.join('、'),
          placeholder: '快手菜、高蛋白',
        },
        {
          key: 'allergens',
          label: '明确含有的过敏原（顿号分隔）',
          value: d?.allergens?.join('、'),
          placeholder: '鱼类、乳制品、花生',
        },
        {
          key: 'verified',
          label: '我已核对食材、调味与过敏原',
          value: d?.verified ? 'yes' : 'no',
          type: 'boolean',
        },
      ]}
      submit={dish ? '保存共享配方' : '确认保存到共享菜单'}
      onClose={onClose}
      onSubmit={async (v) => {
        const result = await p.run(dish ? 'dish.update' : 'dish.create', {
          id: dish?.id,
          revision: dish?.revision,
          name: v.name,
          category: v.category,
          photo,
          minutes: Number(v.minutes),
          servings: Number(v.servings),
          ingredients: parseIngredients(v.ingredients),
          steps: v.steps.split('\n').filter(Boolean),
          tags: v.tags.split(/[,，、]/).filter(Boolean),
          allergens: v.allergens.split(/[,，、]/).filter(Boolean),
          verified: v.verified === 'yes',
        })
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
    [category, setCategory] = useState('全部'),
    [search, setSearch] = useState(''),
    [adding, setAdding] = useState(false),
    wishes = s.wishes[p.session.actorId] || []
  const categories = [
      '全部',
      ...new Set(s.dishes.filter((d) => !d.archived).map((d) => d.category)),
      '想吃',
    ],
    dishes = s.dishes.filter(
      (d) =>
        !d.archived &&
        (category === '全部' ||
          (category === '想吃' ? wishes.includes(d.id) : d.category === category)) &&
        d.name.includes(search)
    )
  return (
    <View className="page-content">
      <View className="row between">
        <View>
          <Text className="page-title">我们家的拿手菜</Text>
          <Text className="muted">
            {s.dishes.filter((d) => !d.archived).length} 道收藏 · {s.members.length} 人一起打理
          </Text>
        </View>
        <Button className="square-add" onClick={() => p.go('capture')}>
          <Icon name="plus-white" />
        </Button>
      </View>
      <View className="search-box">
        <Icon name="search" className="search-icon" />
        <Input
          placeholder="找一道今天想吃的菜"
          value={search}
          onInput={(e) => setSearch(e.detail.value)}
        />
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
          {dishes.map((d) => (
            <View className="dish-card" key={d.id}>
              <View className="dish-photo-wrap" onClick={() => p.go('detail', d.id)}>
                <Image src={photoUrl(d.photo)} className="dish-photo" mode="aspectFill" />
                {!d.photo && <Text className="image-note">示意图</Text>}
              </View>
              <Button
                className={'wish-button ' + (wishes.includes(d.id) ? 'on' : '')}
                onClick={() => void p.run('wish.toggle', { id: d.id }).catch(() => {})}
              >
                <Icon
                  name={wishes.includes(d.id) ? 'heart-filled' : 'heart'}
                  className="wish-icon"
                />
              </Button>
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
                <Tag>{d.tags[0] || d.category}</Tag>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Empty
          title={search ? '暂时没找到这道菜' : '把第一道拿手菜放进来'}
          description="自己录入，也可以从示例照片开始体验。"
          action={{ label: '手动录入菜品', onClick: () => setAdding(true) }}
        />
      )}
      <Link onClick={() => setAdding(true)}>
        <Icon name="plus" className="inline-icon" />
        手动录入一道菜
      </Link>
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
        title="菜品不存在或已归档"
        action={{ label: '回到共享菜单', onClick: () => p.go('menu') }}
      />
    )
  return (
    <View>
      <Image className="detail-hero" src={photoUrl(d.photo)} mode="aspectFill" />
      <View className="page-content detail-body">
        <View className="row between">
          <Text className="page-title">{d.name}</Text>
          <View className="row detail-actions">
            <Button className="icon-button" openType="share">
              <Icon name="share-2-green" className="inline-icon" />
              分享
            </Button>
            <Button
              className={
                'wish-button inline ' +
                ((s.wishes[p.session.actorId] || []).includes(d.id) ? 'on' : '')
              }
              onClick={() => void p.run('wish.toggle', { id: d.id }).catch(() => {})}
            >
              <Icon
                name={(s.wishes[p.session.actorId] || []).includes(d.id) ? 'heart-filled' : 'heart'}
                className="wish-icon"
              />
            </Button>
          </View>
        </View>
        <Text className="muted">
          {s.members.find((m) => m.id === d.creatorId)?.name || '家人'}贡献的拿手菜 · {d.servings}{' '}
          人份标准配方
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
              await addDishToMeal(p, s, d.id)
            } catch (e) {
              void notify((e as Error).message)
            }
          }}
        >
          <Icon name="plus-white" className="button-icon" />
          加入今晚菜单
        </Primary>
        <Link onClick={() => setEditing(true)}>
          <Icon name="pencil" className="inline-icon" />
          编辑这道拿手菜
        </Link>
        <Link
          onClick={async () => {
            if (await confirm('归档菜品', '菜品将从菜单隐藏，历史用餐记录会保留。')) {
              await p.run('dish.archive', { id: d.id, revision: d.revision })
              p.go('menu')
            }
          }}
        >
          <Icon name="archive" className="inline-icon" />
          归档这道菜
        </Link>
        {editing && <DishForm dish={d} onClose={() => setEditing(false)} />}
      </View>
    </View>
  )
}
