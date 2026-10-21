import { useState } from 'react'
import { View, Text, Button } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { Primary, Link, NavLink, Empty, FormSheet } from '../components/ui'
import { Icon } from '../components/Icon'
import { day } from '../domain'
import type { Batch } from '../domain'
import { localId } from '../services/local'
import { requirements, shortages } from '../domain/recommend'
import { selectedIds } from '../domain'

export function ShoppingPage() {
  const p = usePlanner(),
    s = useSpace(),
    m =
      s.meals.find((m) => m.id === p.mealId) ||
      s.meals.find((m) => ['collecting', 'cooking'].includes(m.status)),
    [selected, setSelected] = useState<string[]>([]),
    [amounts, setAmounts] = useState<Record<string, number>>({}),
    [details, setDetails] = useState<Record<string, { place: string; expiresOn: string }>>({}),
    [edit, setEdit] = useState<{ name: string; qty: number; unit: string } | null>(null),
    [nonce, setNonce] = useState(localId)
  if (!m)
    return (
      <Empty
        title="先确定一起吃哪一餐"
        action={{ label: '发起一餐', onClick: () => p.go('meal') }}
      />
    )
  const dishes = m.dishes.length ? m.dishes : s.dishes.filter((d) => selectedIds(m).includes(d.id)),
    missing = shortages(s, dishes, m.servings, Date.now()),
    needs = requirements(dishes, m.servings),
    key = (i: { name: string; unit: string }) => i.name + '|' + i.unit
  return (
    <View className="page-content">
      <Text className="page-title">买齐这一餐的期待</Text>
      <Text className="muted">
        {m.date} · {m.name} · 合并同名同单位食材
      </Text>
      <View className="card pale">
        <Text className="section-title">
          {missing.length ? '还差 ' + missing.length + ' 样，顺路带回家' : '家里已经备齐，放心开饭'}
        </Text>
        <Text className="muted">已扣除可用库存；未知日期请人工核实，过期批次不计入。</Text>
      </View>
      {missing.map((i) => (
        <View className="card purchase-row" key={key(i)}>
          <View className="row between">
            <Button
              className={'check-square ' + (selected.includes(key(i)) ? 'checked' : '')}
              onClick={() => {
                setNonce(localId())
                setSelected(
                  selected.includes(key(i))
                    ? selected.filter((v) => v !== key(i))
                    : [...selected, key(i)]
                )
              }}
            >
              {selected.includes(key(i)) && <Icon name="check-white" className="inline-icon" />}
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
            <Link onClick={() => setEdit(i)}>
              <Icon name="pencil" className="inline-icon" />
              购买 {amounts[key(i)] ?? i.qty} {i.unit}
            </Link>
          </View>
        </View>
      ))}
      {missing.length > 0 && (
        <Primary
          disabled={p.busy || !selected.length}
          onClick={async () => {
            await p.run('purchase.confirm', {
              mealId: m.id,
              requestId: nonce,
              items: missing
                .filter((i) => selected.includes(key(i)))
                .map((i) => ({
                  ...i,
                  qty: amounts[key(i)] ?? i.qty,
                  place: details[key(i)]?.place || '冷藏',
                  expiresOn: details[key(i)]?.expiresOn || '',
                })),
            })
            setSelected([])
          }}
        >
          <Icon name="check-white" className="button-icon" />
          确认已购并入库（{selected.length} 项）
        </Primary>
      )}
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
      <NavLink onClick={() => p.go('inventory')}>返回我的小冰箱</NavLink>
      {edit && (
        <FormSheet
          title={'实际购买 · ' + edit.name}
          description={'单位为 ' + edit.unit + '，入库位置和保质日期可稍后在食材页调整。'}
          fields={[
            {
              key: 'qty',
              label: '实际购买数量',
              value: String(amounts[key(edit)] ?? edit.qty),
              type: 'digit',
              required: true,
            },
            {
              key: 'place',
              label: '存放位置（冷藏 / 冷冻 / 常温）',
              value: details[key(edit)]?.place || '冷藏',
              required: true,
            },
            {
              key: 'expiresOn',
              label: '保质日期 YYYY-MM-DD（可空）',
              value: details[key(edit)]?.expiresOn || '',
            },
          ]}
          submit="更新购买信息"
          onClose={() => setEdit(null)}
          onSubmit={(v) => {
            const qty = Number(v.qty)
            if (!(qty > 0 && qty <= 100000)) throw new Error('购买量必须为正数，且不超过 100000')
            setAmounts({ ...amounts, [key(edit)]: qty })
            setDetails({
              ...details,
              [key(edit)]: { place: v.place, expiresOn: v.expiresOn },
            })
            setNonce(localId())
            setEdit(null)
          }}
        />
      )}
    </View>
  )
}
