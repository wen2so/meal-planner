import { useRef, useState } from 'react'
import { useScopedState } from '../services/useScopedState'

import { View, Text, Image, Button, Input } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import {
  Primary,
  Link,
  NavLink,
  FormSheet,
  Tag,
  Empty,
  SrOnly,
  confirm,
  notify,
} from '../components/ui'
import { Icon } from '../components/Icon'
import { MealReviewCard } from '../components/MealReviewCard'
import { selectedIds, canManageMeal, day, conflict } from '../domain'
import { memberConstraints } from '../domain/foods'
import { photoUrl } from '../services/photos'
import { friendlyDate, mealSlot } from '../services/format'
import { reviewSummary } from '../services/review'

export function MealPage() {
  const p = usePlanner(),
    s = useSpace(),
    m =
      s.meals.find((m) => m.id === p.mealId) ||
      s.meals.find((m) => m.status === 'collecting' || m.status === 'cooking'),
    [creating, setCreating] = useState(false),
    [editingSetup, setEditingSetup] = useState(false),
    [diners, setDiners] = useState(s.members.map((m) => m.id)),
    [mealServings, setMealServings] = useState(s.members.length),
    [servingsTouched, setServingsTouched] = useState(false),
    [onlySelected, setOnlySelected] = useScopedState('meal-filter:' + m?.id, false),
    [search, setSearch] = useScopedState('meal-search:' + m?.id, ''),
    [sortByVotes, setSortByVotes] = useScopedState('meal-sort:' + m?.id, false),
    [draftSelections, setDraftSelections] = useState<string[] | null>(null),
    [pendingDish, setPendingDish] = useState(''),
    pendingRef = useRef(false)
  const ids = m ? selectedIds(m) : [],
    mine = draftSelections ?? (m?.selections[p.session.actorId] || []),
    locked = m?.status !== 'collecting',
    manager = !!m && canManageMeal(s, p.session.actorId, m),
    canChoose = !!m && m.status === 'collecting' && m.diners.includes(p.session.actorId),
    dinerList = m ? s.members.filter((x) => m.diners.includes(x.id)) : [],
    activeMeals = s.meals.filter((x) => ['collecting', 'cooking'].includes(x.status)),
    review = reviewSummary({ members: dinerList, dishes: s.dishes }),
    overdue = !!m && ['collecting', 'cooking'].includes(m.status) && m.date < day(Date.now()),
    dinerHasConstraints = dinerList.some((x) => memberConstraints(x).length > 0),
    dinerConstraintLabels = [
      ...new Set(dinerList.flatMap((x) => memberConstraints(x).map((item) => item.label))),
    ],
    allDishes = m
      ? m.status === 'cooking' || m.status === 'completed'
        ? m.dishes
        : s.dishes.filter(
            (d) => (!d.archived || ids.includes(d.id)) && (!onlySelected || ids.includes(d.id))
          )
      : [],
    query = search.trim(),
    ds = allDishes
      .filter(
        (d) =>
          !query ||
          d.name.includes(query) ||
          d.tags.some((t) => t.includes(query)) ||
          d.ingredients.some((i) => i.name.includes(query))
      )
      .sort((a, b) => (sortByVotes ? votes(b.id) - votes(a.id) : 0))
  function votes(id: string) {
    return m ? Object.values(m.selections).filter((v) => v.includes(id)).length : 0
  }
  function openCreate() {
    setDiners(s.members.map((x) => x.id))
    setMealServings(s.members.length)
    setServingsTouched(false)
    setCreating(true)
  }
  function openSetup() {
    if (!m) return
    setDiners(m.diners)
    setMealServings(m.servings)
    setServingsTouched(true)
    setEditingSetup(true)
  }
  function toggleDiner(id: string) {
    const next = diners.includes(id) ? diners.filter((x) => x !== id) : [...diners, id]
    if (!next.length) {
      void notify('至少保留一位就餐成员')
      return
    }
    setDiners(next)
    if (!servingsTouched) setMealServings(Math.max(1, next.length))
  }
  function changeServings(value: number) {
    setServingsTouched(true)
    setMealServings(Math.min(20, Math.max(1, value)))
  }
  async function cancelMeal() {
    if (!m) return
    if (await confirm('取消这餐', '用餐活动会标记为取消，不会扣减库存。')) {
      await p.run('meal.cancel', { mealId: m.id }, '已取消这次用餐')
      p.goTab('home')
    }
  }
  async function moveToToday() {
    if (!m || m.status !== 'collecting') return
    await p.run(
      'meal.update',
      {
        mealId: m.id,
        revision: m.revision,
        name: m.name,
        date: day(Date.now()),
        diners: m.diners,
        servings: m.servings,
      },
      '已改到今天'
    )
  }
  async function choose(id: string) {
    if (!m || pendingRef.current || !canChoose) return
    pendingRef.current = true
    const selected = mine.includes(id),
      next = selected ? mine.filter((x) => x !== id) : [...mine, id]
    setDraftSelections(next)
    setPendingDish(id)
    try {
      await p.run('meal.choose', { mealId: m.id, dishId: id, selected: !selected })
    } catch {
      /* 错误由 run 统一提示 */
    } finally {
      pendingRef.current = false
      setPendingDish('')
      setDraftSelections(null)
    }
  }
  async function confirmMeal() {
    if (!m) return
    if (
      await confirm(
        '确认今晚菜单',
        `共 ${ids.length} 道菜。确认后进入制作状态，实际消耗在做完后核对，这一步不会扣减库存。`
      )
    ) {
      try {
        await p.run(
          'meal.confirm',
          { mealId: m.id, revision: m.revision },
          '菜单已确认，开始做饭吧'
        )
      } catch {
        p.refresh()
      }
    }
  }
  return (
    <View className="page-content meal-page">
      <View className="row between">
        <Text className="page-title">
          {m?.status === 'completed' ? '这一餐，圆满收尾' : '一起好好吃'}
        </Text>
        <Button className="icon-button" onClick={openCreate}>
          <Icon name="plus" className="inline-icon" />
          发起一餐
        </Button>
      </View>
      <View className="row between">
        <Text className="muted">
          {m
            ? `${friendlyDate(m.date)} · ${m.name} · ${m.servings} 人份`
            : '把家人叫上桌，一起决定吃什么'}
        </Text>
        {m && (
          <Tag warm={m.status === 'cooking'}>
            {
              { collecting: '点菜中', cooking: '制作中', completed: '已完成', cancelled: '已取消' }[
                m.status
              ]
            }
          </Tag>
        )}
      </View>
      {m?.status === 'collecting' && (
        <Button className="link-button" openType="share">
          <Icon name="share-2-green" className="inline-icon" />
          叫家人来一起选菜
        </Button>
      )}
      {activeMeals.length > 1 && (
        <View className="filter-row rail">
          {activeMeals.map((x) => (
            <Button
              key={x.id}
              className={'filter ' + (x.id === m?.id ? 'selected' : '')}
              onClick={() => p.go('meal', x.id)}
            >
              {friendlyDate(x.date)} {x.name}
            </Button>
          ))}
        </View>
      )}
      {overdue && m && (
        <View className="card warm-card">
          <Text className="item-title">这餐的日期已经过了</Text>
          <Text className="muted">
            原定 {friendlyDate(m.date)}。
            {m.status === 'cooking'
              ? '如果已经做完，去收尾；也可以取消这次用餐。'
              : '可以改到今天继续，或者取消。'}
          </Text>
          {manager ? (
            <View className="row inline-actions">
              {m.status === 'collecting' && (
                <Link onClick={() => void moveToToday()}>改到今天</Link>
              )}
              {m.status === 'cooking' && <Link onClick={() => p.go('complete', m.id)}>去收尾</Link>}
              <Link className="danger-link" onClick={() => void cancelMeal()}>
                取消这餐
              </Link>
            </View>
          ) : (
            <Text className="small-muted">请发起人或管理员处理。</Text>
          )}
        </View>
      )}
      {!m ? (
        <Empty
          icon="people"
          title="发起今天的第一餐"
          description="确定就餐成员，大家分别选择想吃的菜。"
          action={{ label: '发起一餐', onClick: openCreate }}
        />
      ) : (
        <View>
          <View className="card">
            <View className="row between">
              <View className="row">
                <View className="avatar-group">
                  {m.diners.slice(0, 5).map((id) => (
                    <Text className="avatar" key={id}>
                      {s.members.find((x) => x.id === id)?.name.slice(0, 1) || '家'}
                    </Text>
                  ))}
                </View>
                <Text>{m.diners.length} 位家人就餐</Text>
              </View>
              <NavLink onClick={() => p.go('space')}>家人资料</NavLink>
            </View>
            <Text className="muted spaced-small">
              禁忌：{dinerConstraintLabels.join('、') || '未设置明确禁忌'}
            </Text>
            {!m.diners.includes(p.session.actorId) && (
              <Text className="warning-text">你不在这一餐的就餐成员里，可以查看大家的选择。</Text>
            )}
            {manager && m.status === 'collecting' && (
              <View className="row inline-actions">
                <Link onClick={openSetup}>调整成员和份数</Link>
              </View>
            )}
          </View>
          {dinerHasConstraints && review.total > 0 && (
            <View className="card warm-card" onClick={() => p.go('review')}>
              <View className="row between">
                <Text className="muted">
                  有 {review.total} 项饮食资料或配方待核对，部分菜暂时不能选。
                </Text>
                <Icon name="chevron-right" className="inline-icon" />
              </View>
            </View>
          )}
          <View className="row between section-heading">
            <View>
              <Text className="section-title">给这一餐选菜</Text>
              <Text className="small-muted">每人独立选择，发起人最后确认</Text>
            </View>
            {!locked && <NavLink onClick={() => p.go('wheel', m.id)}>转盘帮我选</NavLink>}
          </View>
          <View className="search-box meal-search">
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
          {!locked && (
            <View className="row between meal-toolbar">
              <View className="filter-row meal-toolbar-filters">
                <Button
                  className={'filter ' + (!onlySelected ? 'selected' : '')}
                  onClick={() => setOnlySelected(false)}
                >
                  全部菜品
                </Button>
                <Button
                  className={'filter ' + (onlySelected ? 'selected' : '')}
                  onClick={() => setOnlySelected(true)}
                >
                  已选菜品
                </Button>
              </View>
              <Button className="link-button" onClick={() => setSortByVotes(!sortByVotes)}>
                <Icon name={sortByVotes ? 'check' : 'list-checks'} className="inline-icon" />
                {sortByVotes ? '恢复默认排序' : '按票数排序'}
              </Button>
            </View>
          )}
          {ds.length ? (
            ds.map((d) => {
              const picked = ids.includes(d.id),
                minePicked = mine.includes(d.id),
                count = votes(d.id),
                why = conflict(d, dinerList)
              return (
                <View className="meal-dish card row between" key={d.id}>
                  <View className="meal-thumb-wrap">
                    <Image
                      src={photoUrl(d.photo)}
                      className="meal-thumb"
                      mode="aspectFill"
                      onClick={() => p.go('detail', d.id)}
                    />
                    {!d.photo && <Text className="meal-thumb-note">示意图</Text>}
                  </View>
                  <View className="meal-dish-copy" onClick={() => p.go('detail', d.id)}>
                    <Text className="item-title">{d.name}</Text>
                    <Text className="muted">
                      {d.minutes} 分钟 · {count} 人想吃
                    </Text>
                    <Tag warm={!!why}>{why ? '暂不能选' : d.category}</Tag>
                    {why && <Text className="conflict-note">{why}</Text>}
                  </View>
                  {!locked && canChoose && (
                    <Button
                      className={'choose-button ' + (minePicked ? 'selected' : '')}
                      disabled={(!!why && !minePicked) || !!pendingDish}
                      onClick={() => void choose(d.id)}
                    >
                      <Icon name={minePicked ? 'check-white' : 'plus'} className="choose-icon" />
                      <SrOnly>{minePicked ? '取消选择' : why ? '不可选择' : '选择这道菜'}</SrOnly>
                    </Button>
                  )}
                  {locked && picked && <Icon name="check" className="selected-mark" />}
                </View>
              )
            })
          ) : (
            <Empty
              icon={query ? 'search' : 'book'}
              title={query ? '没找到这道菜' : onlySelected ? '还没有人选菜' : '先收集几道拿手菜'}
              description={
                query
                  ? `没有找到包含“${query}”的菜品，换个菜名、食材或标签试试。`
                  : onlySelected
                    ? '切回全部菜品，给这一餐添几道吧。'
                    : '去共享菜单收藏几道家人想吃的菜。'
              }
              action={
                query
                  ? { label: '清除搜索', onClick: () => setSearch('') }
                  : onlySelected
                    ? { label: '查看全部菜品', onClick: () => setOnlySelected(false) }
                    : { label: '去共享菜单', onClick: () => p.goTab('menu') }
              }
            />
          )}
          <Text className="local-note">
            已选 {locked ? m.dishes.length : ids.length} 道，其中我选了 {mine.length} 道 ·
            确认菜单时不会扣减库存
          </Text>
          {m.status === 'cooking' && (
            <View>
              <Primary onClick={() => p.go('cooking', m.id)}>
                <Icon name="chef-hat" className="button-icon" />
                开始做饭
              </Primary>
              <Link onClick={() => p.go('complete', m.id)}>做完了，直接核对食材消耗</Link>
              <NavLink onClick={() => p.go('shopping', m.id)}>查看这餐的采购清单</NavLink>
              {manager && (
                <Link
                  onClick={async () => {
                    if (await confirm('调整菜单', '将回到点菜状态，库存保持不变。'))
                      await p.run('meal.reopen', { mealId: m.id }, '已回到点菜状态')
                  }}
                >
                  调整菜单
                </Link>
              )}
            </View>
          )}
          {m.status === 'completed' && (
            <Primary onClick={() => p.go('complete', m.id)}>查看用餐记录</Primary>
          )}
          {manager && ['collecting', 'cooking'].includes(m.status) && (
            <Link className="danger-link" onClick={() => void cancelMeal()}>
              取消这次用餐
            </Link>
          )}
          {m.status === 'collecting' && (
            <View className="meal-action-bar">
              <View className="meal-action-copy">
                <Text className="item-title">我选了 {mine.length} 道</Text>
                <Text className="small-muted">
                  共 {ids.length} 道 ·{' '}
                  {manager ? '确认后进入制作，不会扣库存' : '等发起人或管理员确认菜单'}
                </Text>
              </View>
              {manager ? (
                <Button
                  className="primary"
                  disabled={p.busy || !ids.length}
                  onClick={() => void confirmMeal()}
                >
                  确认菜单
                </Button>
              ) : (
                <Button className="icon-button" openType="share">
                  <Icon name="share-2-green" className="inline-icon" />
                  叫家人
                </Button>
              )}
            </View>
          )}
        </View>
      )}
      {m && (m.dishes.length > 0 || selectedIds(m).length > 0) && m.status !== 'cancelled' && (
        <MealReviewCard
          input={{ mealId: m.id, revision: m.revision }}
          automatic={!!s.aiReviewEnabled}
        />
      )}
      {s.meals.some((x) => x.status === 'completed') && (
        <NavLink onClick={() => p.go('history')}>查看以前一起吃过的饭</NavLink>
      )}
      {(creating || editingSetup) && (
        <FormSheet
          title={editingSetup ? '调整这一餐' : '发起一餐'}
          description={
            editingSetup
              ? '调整后，大家的选择会保留；被移出的家人，其未确认选择会一并移除。'
              : '创建后，家人打开小程序就能一起选菜，也可以直接分享给他们。'
          }
          dirty={
            editingSetup && m
              ? diners.slice().sort().join(',') !== m.diners.slice().sort().join(',') ||
                mealServings !== m.servings
              : diners.join(',') !== s.members.map((x) => x.id).join(',') ||
                mealServings !== s.members.length
          }
          header={
            <View>
              <Text className="field-label">谁一起吃？</Text>
              <View className="filter-row">
                {s.members.map((x) => (
                  <Button
                    key={x.id}
                    className={'filter ' + (diners.includes(x.id) ? 'selected' : '')}
                    onClick={() => toggleDiner(x.id)}
                  >
                    {diners.includes(x.id) && <Icon name="check-white" className="inline-icon" />}
                    {x.name}
                  </Button>
                ))}
              </View>
              <View className="row between spaced-small">
                <View>
                  <Text className="field-label">准备几人份</Text>
                  <Text className="small-muted">默认与就餐人数一致，可手动调整</Text>
                </View>
                <View className="stepper">
                  <Button
                    className="stepper-button"
                    disabled={mealServings <= 1}
                    onClick={() => changeServings(mealServings - 1)}
                  >
                    <Icon name="minus" />
                  </Button>
                  <Text className="stepper-value">{mealServings}</Text>
                  <Button
                    className="stepper-button"
                    disabled={mealServings >= 20}
                    onClick={() => changeServings(mealServings + 1)}
                  >
                    <Icon name="plus" />
                  </Button>
                </View>
              </View>
              {editingSetup && m && m.diners.some((id) => !diners.includes(id)) && (
                <Text className="warning-text">
                  被移出的家人，其未确认的选择会一并移除；如果没有人就餐，这餐会取消。
                </Text>
              )}
            </View>
          }
          fields={[
            {
              key: 'name',
              label: '餐次名称',
              value: editingSetup ? m?.name : mealSlot(),
              required: true,
            },
            {
              key: 'date',
              label: '用餐日期',
              value: editingSetup ? m?.date : day(Date.now()),
              type: 'date',
              required: true,
              minToday: !editingSetup,
            },
          ]}
          submit={editingSetup ? '保存餐次安排' : '创建并开始点菜'}
          onClose={() => {
            setCreating(false)
            setEditingSetup(false)
          }}
          onSubmit={async (v) => {
            if (!diners.length) throw new Error('请至少选择一位就餐成员')
            if (editingSetup && m) {
              await p.run(
                'meal.update',
                { mealId: m.id, revision: m.revision, ...v, diners, servings: mealServings },
                '餐次安排已更新'
              )
              setEditingSetup(false)
              return
            }
            const id = await p.run(
              'meal.create',
              { ...v, diners, servings: mealServings },
              '餐次已创建，叫家人来选菜吧'
            )
            setCreating(false)
            p.go('meal', String(id))
          }}
        />
      )}
    </View>
  )
}
