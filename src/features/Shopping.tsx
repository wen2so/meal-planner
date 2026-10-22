import { useState } from 'react'
import { useScopedState } from '../services/useScopedState'

import { View, Text, Button } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { Primary, Link, Empty, FormSheet, SrOnly } from '../components/ui'
import { Icon } from '../components/Icon'
import { newId } from '../services/ids'
import { requirements, shortages } from '../domain/recommend'
import { selectedIds } from '../domain'
import { STORAGE_PLACES } from '../services/constants'
import { friendlyDate } from '../services/format'

export function ShoppingPage() {
  const p = usePlanner(),
    s = useSpace(),
    m =
      s.meals.find((m) => m.id === p.mealId) ||
      s.meals.find((m) => ['collecting', 'cooking'].includes(m.status)),
    [selected, setSelected] = useScopedState<string[]>('shopping-selected:' + m?.id, []),
    [amounts, setAmounts] = useScopedState<Record<string, number>>('shopping-amounts:' + m?.id, {}),
    [details, setDetails] = useScopedState<Record<string, { place: string; expiresOn: string }>>(
      'shopping-details:' + m?.id,
      {}
    ),
    [edit, setEdit] = useState<{ name: string; qty: number; unit: string } | null>(null),
    [added, setAdded] = useState(0),
    [nonce, setNonce] = useScopedState('shopping-nonce:' + m?.id, newId)
  if (!m)
    return (
      <Empty
        icon="shopping-basket"
        title="先确定一起吃哪一餐"
        action={{ label: '发起一餐', onClick: () => p.go('meal') }}
      />
    )
  const dishes = m.dishes.length ? m.dishes : s.dishes.filter((d) => selectedIds(m).includes(d.id)),
    missing = shortages(s, dishes, m.servings, Date.now()),
    ordered = [...missing].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN')),
    needs = requirements(dishes, m.servings),
    key = (i: { name: string; unit: string }) => i.name + '|' + i.unit,
    picked = ordered.filter((i) => selected.includes(key(i))),
    allSelected = ordered.length > 0 && picked.length === ordered.length,
    tooMany = picked.length > 40
  function toggleAll() {
    setNonce(newId())
    setAdded(0)
    setSelected(allSelected ? [] : ordered.map((i) => key(i)))
  }
  function toggleItem(itemKey: string) {
    setNonce(newId())
    setAdded(0)
    setSelected(
      selected.includes(itemKey)
        ? selected.filter((value) => value !== itemKey)
        : [...selected, itemKey]
    )
  }
  return (
    <View className="page-content">
      <Text className="page-title">买齐这一餐的期待</Text>
      <Text className="muted">
        {friendlyDate(m.date)} · {m.name} · 合并同名同单位食材
      </Text>
      <View className="card pale">
        <Text className="section-title">
          {missing.length ? '还差 ' + missing.length + ' 样，顺路带回家' : '家里已经备齐，放心开饭'}
        </Text>
        <Text className="muted">已扣除可用库存；日期不确定的食材请再确认，过期食材不算在内。</Text>
      </View>
      {ordered.length > 0 && (
        <View className="row between spaced-small">
          <Text className="muted">勾选实际买到的食材</Text>
          <Button className="link-button" onClick={toggleAll}>
            {allSelected ? '取消全选' : '全选'}
          </Button>
        </View>
      )}
      {ordered.map((i) => (
        <View className="card purchase-row" key={key(i)} onClick={() => toggleItem(key(i))}>
          <View className="row between">
            <Button
              className={'check-square ' + (selected.includes(key(i)) ? 'checked' : '')}
              onClick={(e) => {
                e.stopPropagation()
                toggleItem(key(i))
              }}
            >
              {selected.includes(key(i)) && <Icon name="check-white" className="inline-icon" />}
              <SrOnly>{selected.includes(key(i)) ? '取消勾选' : '勾选已购买'}</SrOnly>
            </Button>
            <View className="stock-copy">
              <Text className="item-title">{i.name}</Text>
              <Text className="muted">
                缺少 {i.qty} {i.unit}
                {details[key(i)]
                  ? ' · 入库 ' +
                    details[key(i)].place +
                    (details[key(i)].expiresOn ? ' · ' + details[key(i)].expiresOn : '')
                  : ''}
              </Text>
            </View>
            <View onClick={(e) => e.stopPropagation()}>
              <Link onClick={() => setEdit(i)}>
                <Icon name="pencil" className="inline-icon" />
                实购 {amounts[key(i)] ?? i.qty} {i.unit}
              </Link>
            </View>
          </View>
        </View>
      ))}
      {ordered.length > 0 && (
        <Primary
          disabled={p.busy || !picked.length || tooMany}
          onClick={async () => {
            const items = picked.map((i) => ({
              ...i,
              qty: amounts[key(i)] ?? i.qty,
              place: details[key(i)]?.place || '冷藏',
              expiresOn: details[key(i)]?.expiresOn || '',
            }))
            await p.run(
              'purchase.confirm',
              { mealId: m.id, requestId: nonce, items },
              `已入库 ${items.length} 项`
            )
            setSelected([])
            setAdded(items.length)
          }}
        >
          <Icon name="check-white" className="button-icon" />
          确认已购并入库（{picked.length} 项）
        </Primary>
      )}
      {added > 0 && (
        <View className="card pale">
          <Text className="section-title">已入库 {added} 项</Text>
          <Text className="muted">食材已经放进冰箱。做完饭后，记得回来核对实际消耗。</Text>
          <Link onClick={() => p.go('meal', m.id)}>回到这一餐</Link>
        </View>
      )}
      {tooMany && <Text className="warning-text">一次最多入库 40 项，请先取消一部分勾选。</Text>}
      <Text className="section-title spaced">家里已经有</Text>
      <View className="card">
        {needs
          .filter((i) => !missing.some((v) => key(v) === key(i)))
          .map((i) => (
            <View key={key(i)} className="ingredient-row">
              <View className="icon-text">
                <Icon name="check" className="inline-icon" />
                <Text>{i.name}</Text>
              </View>
              <Text>
                满足 {i.qty} {i.unit}
              </Text>
            </View>
          ))}
        {!needs.length && <Text className="muted">先选好这餐的菜品，再生成采购需求。</Text>}
      </View>
      {edit && (
        <FormSheet
          title={'实际购买 · ' + edit.name}
          description={'单位为 ' + edit.unit + '；入库位置和保质日期之后也可以在食材页调整。'}
          fields={[
            {
              key: 'qty',
              label: '实际购买数量',
              value: String(amounts[key(edit)] ?? edit.qty),
              type: 'digit',
              required: true,
              validate: (v) =>
                Number(v) > 0 && Number(v) <= 100000
                  ? undefined
                  : '购买量必须为正数，且不超过 100000',
            },
            {
              key: 'place',
              label: '存放位置',
              value: details[key(edit)]?.place || '冷藏',
              type: 'select',
              options: STORAGE_PLACES,
              required: true,
            },
            {
              key: 'expiresOn',
              label: '保质日期（可空）',
              value: details[key(edit)]?.expiresOn || '',
              type: 'date',
            },
          ]}
          submit="更新购买信息"
          onClose={() => setEdit(null)}
          onSubmit={(v) => {
            setAmounts({ ...amounts, [key(edit)]: Number(v.qty) })
            setDetails({
              ...details,
              [key(edit)]: { place: v.place, expiresOn: v.expiresOn },
            })
            setNonce(newId())
            setAdded(0)
            setEdit(null)
          }}
        />
      )}
    </View>
  )
}
