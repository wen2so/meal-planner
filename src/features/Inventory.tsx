import { useState } from 'react'
import { View, Text, Button } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { NavLink, Tag, Empty, FormSheet } from '../components/ui'
import { Icon } from '../components/Icon'
import type { IconName } from '../components/Icon'
import { day } from '../domain'
import type { Batch } from '../domain'
import { localId } from '../services/local'
import { requirements, shortages } from '../domain/recommend'
import { selectedIds } from '../domain'

export function expiry(b: Batch) {
  if (!b.expiresOn) return '日期待确认'
  const days = Math.round((Date.parse(b.expiresOn) - Date.parse(day(Date.now()))) / 86400000)
  return days < 0 ? '已过期' : days === 0 ? '今天到期' : '还有 ' + days + ' 天'
}
const art: Record<string, IconName> = {
  南瓜: 'sprout',
  菠菜: 'leaf',
  三文鱼: 'fish',
  鸡蛋: 'egg',
  牛奶: 'milk',
  胡萝卜: 'carrot',
  牛油果: 'avocado',
  柠檬: 'citrus',
  大米: 'wheat',
  西兰花: 'broccoli',
  虾: 'shrimp',
  苹果: 'apple',
  葡萄: 'grape',
  樱桃: 'cherry',
  香蕉: 'banana',
  牛肉: 'beef',
  鸡腿: 'drumstick',
  火腿: 'ham',
}
export function InventoryPage() {
  const p = usePlanner(),
    s = useSpace(),
    [filter, setFilter] = useState('全部'),
    [adding, setAdding] = useState(false),
    [editing, setEditing] = useState<Batch | null>(null),
    [nonce, setNonce] = useState(localId),
    [ledger, setLedger] = useState(false)
  const all = s.batches.filter((b) => b.qty > 0),
    today = day(Date.now()),
    soon = day(Date.now() + 3 * 86400000),
    rows = all.filter(
      (b) =>
        filter === '全部' ||
        b.place === filter ||
        (filter === '临期' && b.expiresOn >= today && b.expiresOn <= soon) ||
        (filter === '过期' && b.expiresOn && b.expiresOn < today)
    ),
    meal = s.meals.find((m) => m.status === 'cooking' || m.status === 'collecting')
  return (
    <View className="page-content">
      <View className="row between">
        <View>
          <Text className="page-title">好食材，别浪费</Text>
          <Text className="muted">照顾冰箱，也照顾每一份新鲜</Text>
        </View>
        <Button
          className="square-add"
          onClick={() => {
            setNonce(localId())
            setAdding(true)
          }}
        >
          <Icon name="plus-white" />
        </Button>
      </View>
      <View className="card inventory-stats row">
        <View>
          <Text className="stat-number">{new Set(all.map((b) => b.name + '|' + b.unit)).size}</Text>
          <Text className="muted">种食材 · 按批次记录</Text>
        </View>
        <View>
          <Text className="stat-number orange">
            {all.filter((b) => b.expiresOn >= today && b.expiresOn <= soon).length}
          </Text>
          <Text className="muted">项临期 · 优先安排</Text>
        </View>
      </View>
      <View className="filter-row">
        {['全部', '冷藏', '冷冻', '常温', '临期', '过期'].map((f) => (
          <Button
            key={f}
            className={'filter ' + (filter === f ? 'selected' : '')}
            onClick={() => setFilter(f)}
          >
            {f}
          </Button>
        ))}
      </View>
      {rows.length ? (
        rows.map((b) => (
          <View
            className="card stock-row row between"
            key={b.id}
            onClick={() => {
              setNonce(localId())
              setEditing(b)
            }}
          >
            <View className="ingredient-art">
              <Icon name={art[b.name] || 'sprout'} />
            </View>
            <View className="stock-copy">
              <Text className="item-title">{b.name}</Text>
              <Text className="muted">
                {b.place} · {b.qty} {b.unit}
              </Text>
            </View>
            <Tag warm={!!b.expiresOn && b.expiresOn <= soon}>{expiry(b)}</Tag>
          </View>
        ))
      ) : (
        <Empty title="这里暂时没有食材" description="添加食材或调整筛选条件。" />
      )}
      {meal && (
        <View className="card pale" onClick={() => p.go('shopping', meal.id)}>
          <View className="row between">
            <Text className="section-title">这餐还差哪些食材？</Text>
            <Icon name="chevron-right" className="inline-icon" />
          </View>
          <Text className="muted">采购清单已按标准配方合并，过期批次不计入可用量。</Text>
        </View>
      )}
      <NavLink onClick={() => setLedger(!ledger)}>{ledger ? '收起' : '查看'}库存变动流水</NavLink>
      {ledger && (
        <View className="card">
          {s.movements.length ? (
            s.movements.map((v) => (
              <View className="ledger-row" key={v.id}>
                <Text>
                  {v.name} {v.delta > 0 ? '+' : ''}
                  {v.delta} {v.unit}
                </Text>
                <Text className="muted">
                  {v.reason} · {s.members.find((m) => m.id === v.actorId)?.name || '家人'} ·{' '}
                  {new Date(v.at).toLocaleString('zh-CN')}
                </Text>
              </View>
            ))
          ) : (
            <Text className="muted">还没有库存变动；初始记录为本地体验的示例库存。</Text>
          )}
        </View>
      )}
      {adding && (
        <FormSheet
          title="给冰箱补点新鲜"
          fields={[
            { key: 'name', label: '食材名称', required: true },
            {
              key: 'qty',
              label: '剩余数量（支持小数）',
              value: '1',
              type: 'digit',
              required: true,
            },
            { key: 'unit', label: '单位（g / kg / ml / 个 / 瓶等）', value: 'g', required: true },
            { key: 'place', label: '位置（冷藏 / 冷冻 / 常温）', value: '冷藏', required: true },
            { key: 'expiresOn', label: '保质日期 YYYY-MM-DD（可空）' },
          ]}
          submit="确认入库"
          onClose={() => setAdding(false)}
          onSubmit={async (v) => {
            await p.run('stock.add', { ...v, qty: Number(v.qty), requestId: nonce })
            setAdding(false)
          }}
        />
      )}
      {editing && (
        <FormSheet
          title={editing.name + ' · 盘点实际余量'}
          description={`本批次单位为 ${editing.unit}，${expiry(editing)}。修正会记录流水，不会抹掉历史。`}
          fields={[
            {
              key: 'qty',
              label: '实际余量（填 0 表示已用完或丢弃）',
              value: String(editing.qty),
              type: 'digit',
              required: true,
            },
          ]}
          submit="确认盘点修正"
          onClose={() => setEditing(null)}
          onSubmit={async (v) => {
            await p.run('stock.adjust', {
              id: editing.id,
              qty: Number(v.qty),
              expectedQty: editing.qty,
              requestId: nonce,
            })
            setEditing(null)
          }}
        />
      )}
    </View>
  )
}
