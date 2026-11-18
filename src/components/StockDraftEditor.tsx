import { useState } from 'react'
import { View, Text, Input, Button, Picker } from '@tarojs/components'
import { useScopedState } from '../services/useScopedState'
import type { StockDraft } from '../domain/assistant'
import { day } from '../domain'
import type { Ingredient } from '../domain'
import { STORAGE_PLACES, UNITS } from '../services/constants'
import { Icon } from './Icon'
import { Link, Primary } from './ui'

export interface StockEntry extends Ingredient {
  place: string
  expiresOn: string
}
type Row = { name: string; qty: string; unit: string; place: string; expiresOn: string }
/** 所有数量以文字保留到提交；未知量保持空白，批量保存由领域事务兜底。 */
export function StockDraftEditor({
  initial,
  scope,
  submit = '核对并入库',
  onSubmit,
}: {
  initial: StockDraft[]
  scope: string
  submit?: string
  onSubmit: (items: StockEntry[]) => Promise<void>
}) {
  const [rows, setRows, clearRows] = useScopedState<Row[]>('stock-rows:' + scope, () =>
    initial.map((i) => ({
      name: i.name,
      qty: i.qty ? String(i.qty) : '',
      unit: i.unit || 'g',
      place: i.place || '冷藏',
      expiresOn: i.expiresOn || '',
    }))
  )
  const [error, setError] = useState(''),
    [saving, setSaving] = useState(false)
  function update(index: number, patch: Partial<Row>) {
    setRows((old) => old.map((r, i) => (i === index ? { ...r, ...patch } : r)))
    setError('')
  }
  async function save() {
    if (saving) return
    const invalid = rows.findIndex(
      (r) =>
        !r.name.trim() ||
        !r.qty.trim() ||
        !Number.isFinite(Number(r.qty)) ||
        Number(r.qty) <= 0 ||
        Number(r.qty) > 100000
    )
    if (invalid >= 0 || !rows.length || rows.length > 40) {
      setError(
        invalid >= 0
          ? `第 ${invalid + 1} 项「${rows[invalid].name.trim() || '未命名食材'}」：名称不能空，数量要在 1–100000 之间`
          : '每次只能保存 1–40 项食材'
      )
      return
    }
    setSaving(true)
    try {
      await onSubmit(rows.map((r) => ({ ...r, qty: Number(r.qty) })))
      clearRows()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  return (
    <View className="stock-editor">
      <View className="bulk-toolbar">
        <Text className="small-muted">每样都核对一下数量和日期</Text>
        <Picker
          mode="selector"
          range={STORAGE_PLACES}
          onChange={(e) =>
            setRows(rows.map((r) => ({ ...r, place: STORAGE_PLACES[Number(e.detail.value)] })))
          }
        >
          <View className="bulk-control">
            统一位置
            <Icon name="chevron-down" />
          </View>
        </Picker>
        <Picker
          mode="date"
          value={day(Date.now())}
          onChange={(e) => setRows(rows.map((r) => ({ ...r, expiresOn: String(e.detail.value) })))}
        >
          <View className="bulk-control">
            统一保质期
            <Icon name="calendar-days" />
          </View>
        </Picker>
        {rows.some((r) => r.expiresOn) && (
          <Link onClick={() => setRows(rows.map((r) => ({ ...r, expiresOn: '' })))}>
            清除保质期
          </Link>
        )}
      </View>
      {rows.map((r, index) => (
        <View className="stock-edit-card" key={index}>
          <View className="row between">
            <Input
              className="form-input stock-name-input"
              placeholder="食材名称"
              value={r.name}
              onInput={(e) => update(index, { name: e.detail.value })}
            />
            <Button
              className="icon-button"
              onClick={() => setRows(rows.filter((_, i) => i !== index))}
              aria-label="移除这项食材"
            >
              <Icon name="trash-2" />
            </Button>
          </View>
          <View className="quantity-line">
            <Input
              className={'form-input quantity-input ' + (!r.qty ? 'quantity-missing' : '')}
              type="digit"
              cursorSpacing={24}
              adjustPosition
              placeholder="实际数量"
              value={r.qty}
              onInput={(e) => update(index, { qty: e.detail.value })}
            />
            <Picker
              mode="selector"
              range={UNITS}
              value={Math.max(0, UNITS.indexOf(r.unit))}
              onChange={(e) => update(index, { unit: UNITS[Number(e.detail.value)] })}
            >
              <View className="form-input compact-picker">
                {r.unit}
                <Icon name="chevron-down" />
              </View>
            </Picker>
            <Picker
              mode="selector"
              range={STORAGE_PLACES}
              value={STORAGE_PLACES.indexOf(r.place)}
              onChange={(e) => update(index, { place: STORAGE_PLACES[Number(e.detail.value)] })}
            >
              <View className="form-input compact-picker">
                {r.place}
                <Icon name="chevron-down" />
              </View>
            </Picker>
          </View>
          <View className="row between">
            <Picker
              mode="date"
              value={r.expiresOn || day(Date.now())}
              onChange={(e) => update(index, { expiresOn: String(e.detail.value) })}
            >
              <View className="date-control">
                <Icon name="calendar-days" />
                <Text>{r.expiresOn || '日期未知，点此填写'}</Text>
              </View>
            </Picker>
            {r.expiresOn && <Link onClick={() => update(index, { expiresOn: '' })}>清除日期</Link>}
          </View>
        </View>
      ))}
      <Link
        onClick={() =>
          setRows([...rows, { name: '', qty: '', unit: 'g', place: '冷藏', expiresOn: '' }])
        }
      >
        <Icon name="plus" />
        再加一种食材
      </Link>
      {error && <Text className="field-error">{error}</Text>}
      <Primary disabled={saving || !rows.length} onClick={() => void save()}>
        {saving ? '正在保存…' : submit}
      </Primary>
    </View>
  )
}
