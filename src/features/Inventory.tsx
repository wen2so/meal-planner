import { useState } from 'react'
import { View, Text, Input, Button } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { useScopedState } from '../services/useScopedState'
import { day } from '../domain'
import type { Batch } from '../domain'
import { ingredientKey } from '../domain/recommend'
import { Icon } from '../components/Icon'
import { Link, Primary, Tag, Empty, FormSheet, confirm } from '../components/ui'
import { STORAGE_PLACES } from '../services/constants'
import { newId } from '../services/ids'
import { formatDateTime } from '../services/format'
export function expiry(b: Batch) {
  if (!b.expiresOn) return '日期未知'
  const left = Math.round((Date.parse(b.expiresOn) - Date.parse(day(Date.now()))) / 86400000)
  return left < 0 ? '已过期' : left === 0 ? '今天到期' : `还有 ${left} 天`
}
export function InventoryPage() {
  const p = usePlanner(),
    s = useSpace(),
    today = day(Date.now()),
    soon = day(Date.now() + 3 * 86400000)
  const [query, setQuery] = useScopedState('stock-search', ''),
    [status, setStatus] = useScopedState('stock-status', '全部'),
    [place, setPlace] = useScopedState('stock-place', '全部'),
    [expanded, setExpanded] = useScopedState<string[]>('stock-expanded', [])
  const [editing, setEditing] = useState<Batch | null>(null),
    [ledger, setLedger] = useState(false),
    [nonce, setNonce] = useState(newId)
  const all = s.batches
  const filtered = all.filter(
    (b) =>
      (!query.trim() || b.name.includes(query.trim())) &&
      (place === '全部' || place === b.place) &&
      (status === '全部' ||
        (status === '临期' && b.expiresOn >= today && b.expiresOn <= soon) ||
        (status === '过期' && !!b.expiresOn && b.expiresOn < today) ||
        (status === '日期未知' && !b.expiresOn))
  )
  const groups = [...new Set(filtered.map(ingredientKey))]
    .map((key) => {
      const batches = filtered
        .filter((b) => ingredientKey(b) === key)
        .sort((a, b) => (a.expiresOn || '9999').localeCompare(b.expiresOn || '9999'))
      return {
        key,
        name: batches[0].name,
        unit: batches[0].unit,
        batches,
        next: batches.find((b) => !b.expiresOn || b.expiresOn >= today),
        qty: batches
          .filter((b) => !b.expiresOn || b.expiresOn >= today)
          .reduce((sum, b) => sum + b.qty, 0),
      }
    })
    .sort((a, b) =>
      (a.batches[0].expiresOn || '9999').localeCompare(b.batches[0].expiresOn || '9999')
    )
  return (
    <View className="page-content">
      <View className="row between">
        <View>
          <Text className="page-title">家里的食材</Text>
          <Text className="muted">先用新鲜的，也照顾临期的</Text>
        </View>
        {!!all.length && (
          <Button
            className="icon-button"
            onClick={() => p.go('capture', undefined, { kind: 'stock' })}
          >
            <Icon name="plus" />
            入库
          </Button>
        )}
      </View>
      <View className="inventory-whisper">
        <View className="tiny-pea" />
        <Text>今天，先吃新鲜的。</Text>
      </View>
      <View className="search-box">
        <Icon name="search" />
        <Input value={query} placeholder="找一种食材" onInput={(e) => setQuery(e.detail.value)} />
        {query && <Link onClick={() => setQuery('')}>清除</Link>}
      </View>
      <View className="filter-row rail">
        {['全部', '临期', '过期', '日期未知'].map((value) => (
          <Button
            key={value}
            className={'filter ' + (status === value ? 'selected' : '')}
            onClick={() => setStatus(value)}
          >
            {value}
          </Button>
        ))}
      </View>
      <View className="row between">
        <Text className="small-muted">按保质日期排列</Text>
        <Link
          onClick={async () => {
            const positions = ['全部', ...STORAGE_PLACES]
            const result = await Taro.showActionSheet({
              itemList: ['所有位置', ...STORAGE_PLACES],
            }).catch(() => null)
            if (result) setPlace(positions[result.tapIndex])
          }}
        >
          {place === '全部' ? '所有位置' : place}
          <Icon name="chevron-down" />
        </Link>
      </View>
      {groups.map((group) => (
        <View className="stock-group" key={group.key}>
          <Button
            className="stock-group-heading"
            onClick={() =>
              setExpanded(
                expanded.includes(group.key)
                  ? expanded.filter((key) => key !== group.key)
                  : [...expanded, group.key]
              )
            }
          >
            <Icon name="sprout" />
            <View className="stock-copy">
              <Text className="item-title">{group.name}</Text>
              <Text className="small-muted">
                可用 {Math.round(group.qty * 1000) / 1000} {group.unit} · {group.batches.length} 批
              </Text>
            </View>
            <Tag warm={!group.next || (!!group.next.expiresOn && group.next.expiresOn <= soon)}>
              {group.next ? expiry(group.next) : '已过期'}
            </Tag>
            <Icon name="chevron-down" />
          </Button>
          {expanded.includes(group.key) && (
            <View className="stock-batches">
              {group.batches.map((b) => (
                <Button
                  className="stock-batch-row"
                  key={b.id}
                  onClick={() => {
                    setEditing(b)
                    setNonce(newId())
                  }}
                >
                  <View>
                    <Text>
                      {b.place} · {b.qty} {b.unit}
                    </Text>
                    <Text className="small-muted">
                      {b.expiresOn || '日期未知'} · {expiry(b)}
                    </Text>
                  </View>
                  <Icon name="pencil" />
                </Button>
              ))}
            </View>
          )}
        </View>
      ))}
      {!groups.length && (
        <Empty
          title={all.length ? '没有符合条件的食材' : '给家里添点新鲜'}
          description={all.length ? '试着清除搜索和筛选。' : '拍照或写一段话，整理后一起入库。'}
          action={
            all.length
              ? {
                  label: '清除筛选',
                  onClick: () => {
                    setQuery('')
                    setStatus('全部')
                    setPlace('全部')
                  },
                }
              : { label: '添加食材', onClick: () => p.go('capture', undefined, { kind: 'stock' }) }
          }
        />
      )}
      <Link onClick={() => setLedger(!ledger)}>{ledger ? '收起' : '查看'}库存变动记录</Link>
      {ledger && (
        <View className="card">
          {s.movements.slice(0, 40).map((v) => (
            <View className="ledger-row" key={v.id}>
              <Text>
                {v.name} {v.delta > 0 ? '+' : ''}
                {v.delta} {v.unit}
              </Text>
              <Text className="small-muted">
                {v.reason} · {formatDateTime(v.at)}
              </Text>
            </View>
          ))}
          {!s.movements.length && <Text className="muted">还没有变动记录。</Text>}
        </View>
      )}
      {editing && (
        <FormSheet
          title="盘点这批食材"
          draftScope={editing.id}
          baseRevision={s.inventoryRevision || 0}
          fields={[
            { key: 'name', label: '食材', value: editing.name, required: true },
            {
              key: 'qty',
              label: `实际余量（${editing.unit}）`,
              value: String(editing.qty),
              type: 'digit',
              required: true,
              validate: (v) =>
                Number(v) >= 0 && Number(v) <= 100000 ? undefined : '余量为 0–100000，0 表示用完',
            },
            {
              key: 'place',
              label: '存放位置',
              value: editing.place,
              type: 'select',
              options: STORAGE_PLACES,
            },
            { key: 'expiresOn', label: '保质日期，可留空', value: editing.expiresOn, type: 'date' },
          ]}
          render={() => (
            <Link
              className="danger-link"
              onClick={async () => {
                if (
                  await confirm(
                    '删除库存记录？',
                    '从冰箱清单移除这批食材，菜谱和历史用餐记录保留。'
                  )
                ) {
                  await p.run(
                    'stock.delete',
                    {
                      id: editing.id,
                      expectedQty: editing.qty,
                      requestId: nonce,
                    },
                    '库存记录已删除'
                  )
                  setEditing(null)
                }
              }}
            >
              删除库存记录
            </Link>
          )}
          submit="保存盘点"
          onClose={() => setEditing(null)}
          onSubmit={async (v) => {
            await p.run(
              'stock.update',
              {
                id: editing.id,
                ...v,
                qty: Number(v.qty),
                expectedQty: editing.qty,
                requestId: nonce,
              },
              '盘点已保存'
            )
            setEditing(null)
          }}
        />
      )}
    </View>
  )
}
