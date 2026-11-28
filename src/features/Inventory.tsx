import { useState } from 'react'
import { View } from '@tarojs/components'
import { pantryItems } from '../domain/pantry'
import type { PantryItem } from '../domain/pantry'
import { INPUT_LIMITS } from '../domain/validation'
import { usePlanner, useSpace } from '../services/context'
import { useScopedState } from '../services/useScopedState'
import {
  Banner,
  Button,
  EmptyState,
  Heading,
  List,
  ListItem,
  Section,
  Text,
  TextInput,
} from '../components/ui'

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
      <ListItem
        key={item.name}
        title={item.name}
        endContent={
          <Button
            variant="ghost"
            disabled={saving}
            onClick={() => void change(item.name, !item.present)}
          >
            {item.present ? '用完了' : '又买了'}
          </Button>
        }
      />
    )
  }
  return (
    <View className="page-content">
      <View className="page-header">
        <View className="page-header-copy">
          <Heading level={1}>家里的食材</Heading>
          <Text type="supporting">记下家里有什么，搭配时先用现有的。</Text>
        </View>
      </View>
      <View className="pantry-form">
        <View className="pantry-field">
          <TextInput
            label="食材名"
            isLabelHidden
            value={name}
            onChange={setName}
            placeholder="输入食材名"
            maxLength={INPUT_LIMITS.ingredient}
            isDisabled={saving}
            onEnter={() => void change(name, true, true)}
          />
        </View>
        <Button
          variant="primary"
          icon="plus-white"
          disabled={!name.trim() || saving}
          onClick={() => void change(name, true, true)}
        >
          添加
        </Button>
      </View>
      <Banner status="error" title={error} />
      {present.length ? (
        <Section>
          <View className="section-head">
            <View className="section-copy">
              <Heading level={3}>家里有</Heading>
              <Text type="supporting" tone="secondary">
                {present.length} 样可用
              </Text>
            </View>
          </View>
          <List>{present.map(row)}</List>
        </Section>
      ) : (
        <EmptyState
          title={used.length ? '家里暂时没有可用的食材' : '还没记食材'}
          description={
            used.length
              ? '点下面的「展开」，把又买了的食材恢复回来。'
              : '在上面输入一个食材名就能添加。'
          }
        />
      )}
      {!!used.length && (
        <Section>
          <View className="section-head">
            <View className="section-copy">
              <Heading level={3}>已用完（{used.length}）</Heading>
            </View>
            <Button
              variant="ghost"
              size="sm"
              className="pantry-used-toggle"
              onClick={() => setShowUsed(!showUsed)}
            >
              {showUsed ? '收起' : '展开'}
            </Button>
          </View>
          {showUsed && <List>{used.map(row)}</List>}
          {!showUsed && <Text type="supporting">用过的食材收在这里，再买时点「又买了」。</Text>}
        </Section>
      )}
    </View>
  )
}
