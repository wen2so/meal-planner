import { useState } from 'react'
import { View, Text, Button, Input } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { NavLink, Tag, Empty, FormSheet, Link, SrOnly, confirm } from '../components/ui'
import { Icon } from '../components/Icon'
import type { IconName } from '../components/Icon'
import { day } from '../domain'
import type { Batch } from '../domain'
import { newId } from '../services/ids'
import { STORAGE_PLACES, UNITS } from '../services/constants'
import { formatDateTime } from '../services/format'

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
    [place, setPlace] = useState('全部'),
    [status, setStatus] = useState('全部'),
    [query, setQuery] = useState(''),
    [adding, setAdding] = useState(false),
    [editing, setEditing] = useState<Batch | null>(null),
    [nonce, setNonce] = useState(newId),
    [ledger, setLedger] = useState(false)
  const all = s.batches.filter((b) => b.qty > 0),
    today = day(Date.now()),
    soon = day(Date.now() + 3 * 86400000),
    usable = all.filter((b) => !b.expiresOn || b.expiresOn >= today),
    expired = all.filter((b) => b.expiresOn && b.expiresOn < today),
    expiring = all.filter((b) => b.expiresOn >= today && b.expiresOn <= soon),
    term = query.trim(),
    rows = all
      .filter(
        (b) =>
          (place === '全部' || b.place === place) &&
          (status === '全部' ||
            (status === '临期' && b.expiresOn >= today && b.expiresOn <= soon) ||
            (status === '过期' && b.expiresOn && b.expiresOn < today)) &&
          (!term || b.name.includes(term))
      )
      .sort((a, b) => {
        const rank = (x: Batch) =>
          x.expiresOn && x.expiresOn < today
            ? 0
            : x.expiresOn && x.expiresOn <= soon
              ? 1
              : x.expiresOn
                ? 2
                : 3
        return (
          rank(a) - rank(b) ||
          (a.expiresOn || '9999').localeCompare(b.expiresOn || '9999') ||
          a.name.localeCompare(b.name, 'zh-CN')
        )
      }),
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
            setNonce(newId())
            setAdding(true)
          }}
        >
          <Icon name="plus-white" />
          <SrOnly>添加食材</SrOnly>
        </Button>
      </View>
      <View className="card inventory-stats row">
        <View>
          <Text className="stat-number">
            {new Set(usable.map((b) => b.name + '|' + b.unit)).size}
          </Text>
          <Text className="muted">种食材 · 可用</Text>
        </View>
        <View>
          <Text className="stat-number orange">{expiring.length}</Text>
          <Text className="muted">
            项临期
            {expired.length ? ` · ${expired.length} 项过期` : ' · 优先安排'}
          </Text>
        </View>
      </View>
      <View className="search-box">
        <Icon name="search" className="search-icon" />
        <Input
          placeholder="找一种食材"
          value={query}
          confirmType="search"
          placeholderClass="input-placeholder"
          onInput={(e) => setQuery(e.detail.value)}
        />
        {query && (
          <Button className="search-clear" onClick={() => setQuery('')}>
            <Icon name="x" />
            <SrOnly>清除搜索</SrOnly>
          </Button>
        )}
      </View>
      <View className="filter-row">
        {['全部', '冷藏', '冷冻', '常温'].map((f) => (
          <Button
            key={f}
            className={'filter ' + (place === f ? 'selected' : '')}
            onClick={() => setPlace(f)}
          >
            {f}
          </Button>
        ))}
      </View>
      <View className="filter-row secondary">
        {['全部', '临期', '过期'].map((f) => (
          <Button
            key={f}
            className={'filter ' + (status === f ? 'selected' : '')}
            onClick={() => setStatus(status === f ? '全部' : f)}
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
              setNonce(newId())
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
            <Icon name="chevron-right" className="inline-icon" />
          </View>
        ))
      ) : (
        <Empty
          icon={query ? 'search' : 'fridge'}
          title={query ? '没找到这种食材' : '这里暂时没有食材'}
          description={
            query
              ? `没有找到包含“${query}”的食材，换个名字试试。`
              : '添加常买的食材，记下日期，做饭时更从容。'
          }
          action={
            query
              ? { label: '清除搜索', onClick: () => setQuery('') }
              : {
                  label: '添加食材',
                  onClick: () => {
                    setNonce(newId())
                    setAdding(true)
                  },
                }
          }
        />
      )}
      {meal && (
        <View className="card pale" onClick={() => p.go('shopping', meal.id)}>
          <View className="row between">
            <Text className="section-title">这餐还差哪些食材？</Text>
            <Icon name="chevron-right" className="inline-icon" />
          </View>
          <Text className="muted">采购清单已按配方合并，过期食材不会算进可用量。</Text>
        </View>
      )}
      <NavLink onClick={() => setLedger(!ledger)}>{ledger ? '收起' : '查看'}库存变动记录</NavLink>
      {ledger && (
        <View className="card">
          {s.movements.length ? (
            s.movements.map((v) => (
              <View className="ledger-row" key={v.id}>
                <Text>
                  {v.delta ? `${v.name} ${v.delta > 0 ? '+' : ''}${v.delta} ${v.unit}` : v.name}
                </Text>
                <Text className="muted">
                  {v.reason} · {s.members.find((m) => m.id === v.actorId)?.name || '家人'} ·{' '}
                  {formatDateTime(v.at)}
                </Text>
              </View>
            ))
          ) : (
            <Text className="muted">还没有库存变动记录。</Text>
          )}
        </View>
      )}
      {adding && (
        <FormSheet
          title="给冰箱补点新鲜"
          description="同一食材不同日期可以分开记；不确定保质期可以先留空。"
          fields={[
            { key: 'name', label: '食材名称', required: true },
            {
              key: 'qty',
              label: '数量',
              value: '1',
              type: 'digit',
              required: true,
              validate: (v) =>
                Number(v) > 0 && Number(v) <= 100000 ? undefined : '数量需大于 0，且不超过 100000',
            },
            {
              key: 'unit',
              label: '单位',
              value: 'g',
              type: 'select',
              options: UNITS,
              required: true,
            },
            {
              key: 'place',
              label: '存放位置',
              value: '冷藏',
              type: 'select',
              options: STORAGE_PLACES,
              required: true,
            },
            { key: 'expiresOn', label: '保质日期（可空）', type: 'date' },
          ]}
          submit="确认入库"
          onClose={() => setAdding(false)}
          onSubmit={async (v) => {
            await p.run('stock.add', { ...v, qty: Number(v.qty), requestId: nonce }, '已放进小冰箱')
            setAdding(false)
          }}
        />
      )}
      {editing && (
        <FormSheet
          title={editing.name + ' · 盘点'}
          description={`当前单位是 ${editing.unit}，${expiry(editing)}。盘点就是核对实际余量，修改会留下变动记录。`}
          render={() => (
            <View className="danger-zone">
              <Text className="field-help">丢弃会从可用库存中移除，但仍保留历史记录。</Text>
              <Link
                className="danger-link"
                onClick={async () => {
                  if (
                    await confirm(
                      '丢弃这批食材',
                      '这批食材会记为丢弃并从可用库存中移除，历史记录仍会保留。'
                    )
                  ) {
                    await p.run(
                      'stock.adjust',
                      {
                        id: editing.id,
                        qty: 0,
                        expectedQty: editing.qty,
                        reason: 'discard',
                        requestId: nonce,
                      },
                      '已丢弃这批食材'
                    )
                    setEditing(null)
                  }
                }}
              >
                <Icon name="trash-2" className="inline-icon" />
                全部丢弃这批食材
              </Link>
            </View>
          )}
          fields={[
            { key: 'name', label: '食材名称', value: editing.name, required: true },
            {
              key: 'qty',
              label: '实际余量（填 0 表示已用完）',
              value: String(editing.qty),
              type: 'digit',
              required: true,
              validate: (v) =>
                Number(v) >= 0 && Number(v) <= 100000 ? undefined : '余量需为 0–100000',
            },
            {
              key: 'place',
              label: '存放位置',
              value: editing.place,
              type: 'select',
              options: STORAGE_PLACES,
              required: true,
            },
            {
              key: 'expiresOn',
              label: '保质日期',
              value: editing.expiresOn,
              type: 'date',
            },
          ]}
          submit="保存盘点结果"
          onClose={() => setEditing(null)}
          onSubmit={async (v) => {
            await p.run(
              'stock.update',
              {
                id: editing.id,
                name: v.name,
                place: v.place,
                expiresOn: v.expiresOn,
                qty: Number(v.qty),
                expectedQty: editing.qty,
                requestId: nonce,
              },
              '已更新食材'
            )
            setEditing(null)
          }}
        />
      )}
      <Text className="local-note">
        同一食材多次买入会分别记日期；已过期食材不计入可用库存，也不参与推荐。
      </Text>
    </View>
  )
}
