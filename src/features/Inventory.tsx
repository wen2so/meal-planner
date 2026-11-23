import { useState } from 'react'
import { Button, Input, Text, View } from '@tarojs/components'
import { Empty, ErrorBanner, Link } from '../components/ui'
import { Icon } from '../components/Icon'
import { pantryItems } from '../domain/pantry'
import type { PantryItem } from '../domain/pantry'
import { INPUT_LIMITS } from '../domain/validation'
import { usePlanner, useSpace } from '../services/context'
import { useScopedState } from '../services/useScopedState'

export function InventoryPage() {
  const p = usePlanner()
  const space = useSpace()
  const [name, setName] = useScopedState('pantry-name', '')
  const [showUsed, setShowUsed] = useScopedState('pantry-show-used', false)
  const [error, setError] = useState('')
  const items = pantryItems(space, Date.now())
  const present = items.filter((item) => item.present)
  const used = items.filter((item) => !item.present)
  const saving = !!p.pending['pantry.set:space']

  async function change(item: string, present: boolean, clearInput = false) {
    if (!item.trim() || saving) return
    setError('')
    try {
      await p.run('pantry.set', { names: [item.trim()], present })
      if (clearInput) setName('')
    } catch (error) {
      setError((error as Error).message)
    }
  }

  function row(item: PantryItem) {
    return (
      <View className="pantry-row" key={item.name}>
        <Text className="item-title">{item.name}</Text>
        <Link disabled={saving} onClick={() => void change(item.name, !item.present)}>
          {item.present ? '用完了' : '又买了'}
        </Link>
      </View>
    )
  }
  return (
    <View className="page-content pantry-page">
      <Text className="page-title">家里的食材</Text>
      <View className="pantry-entry">
        <Input
          className="form-input"
          value={name}
          disabled={saving}
          placeholder="输入食材名"
          maxlength={INPUT_LIMITS.ingredient}
          confirmType="done"
          onInput={(event) => setName(event.detail.value)}
          onConfirm={() => void change(name, true, true)}
        />
        <Button
          className="catalog-add"
          disabled={!name.trim() || saving}
          onClick={() => void change(name, true, true)}
        >
          <Icon name="plus" />
          <Text>添加</Text>
        </Button>
      </View>
      <ErrorBanner message={error} />
      {present.length ? (
        <View>
          <Text className="section-title">家里有</Text>
          {present.map(row)}
        </View>
      ) : (
        <Empty title="还没记食材" description="在上面输入一个食材名就能添加。" />
      )}
      {!!used.length && (
        <View>
          <Button className="pantry-used" onClick={() => setShowUsed(!showUsed)}>
            <Text>已用完（{used.length}）</Text>
            <Icon name={showUsed ? 'minus' : 'chevron-down'} />
          </Button>
          {showUsed && used.map(row)}
        </View>
      )}
    </View>
  )
}
