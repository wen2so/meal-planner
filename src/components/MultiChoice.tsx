import { useEffect, useRef, useState } from 'react'
import { Button, ScrollView, View } from '@tarojs/components'
import type { DietOption } from '../domain/diet'
import { splitFoodTags } from '../domain/foods'
import { Icon } from './Icon'
import { Button as UiButton, BottomSheet, TextInput, Text } from './ui'

/** 只从餐桌共享的选项库中选择；输入框仅用于搜索。 */
export function MultiChoice({
  label,
  value,
  options,
  onChange,
  onManage,
}: {
  label: string
  value: string
  options: DietOption[]
  onChange: (value: string) => void
  onManage?: () => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const identities = useRef<Record<string, string>>({})
  const selected = splitFoodTags(value)
  useEffect(() => {
    const next = selected.flatMap((name) => {
      const current = options.find((item) => item.name === name)
      if (current) {
        identities.current[name] = current.id
        return [name]
      }
      const oldId = identities.current[name]
      if (!oldId) return [name]
      const renamed = options.find((item) => item.id === oldId)
      return renamed ? [renamed.name] : []
    })
    if (next.join('、') !== selected.join('、')) onChange([...new Set(next)].join('、'))
  }, [value, options])
  const visible = options.filter(
    (item) => !query.trim() || [item.name, ...item.aliases].join(' ').includes(query.trim())
  )
  const unlisted = selected.filter((name) => !options.some((item) => item.name === name))
  return (
    <View className="multi-choice">
      <Button
        className="choice-open"
        onClick={() => setOpen(true)}
        aria-label={label + '，点击选择'}
      >
        <Text>{selected.length ? selected.join('、') : '选择'}</Text>
        <Icon name="chevron-right" />
      </Button>
      {open && (
        <BottomSheet
          title={label}
          onClose={() => setOpen(false)}
          footer={
            <UiButton variant="primary" block onClick={() => setOpen(false)}>
              选好了
            </UiButton>
          }
        >
          <TextInput
            label="搜索选项"
            isLabelHidden
            startIcon="search"
            hasClear
            value={query}
            onChange={setQuery}
            placeholder="搜索名称或别名"
          />
          <View className="row between choice-heading">
            <Text type="supporting">已选 {selected.length} 项，可多选</Text>
            {onManage && (
              <UiButton variant="ghost" onClick={onManage}>
                管理选项
              </UiButton>
            )}
          </View>
          <ScrollView scrollY className="choice-list">
            <View className="choice-grid">
              {unlisted.map((name) => (
                <Button
                  key={'unlisted:' + name}
                  className="choice-card selected"
                  aria-label={name + '，未在选项库中，点击移除'}
                  onClick={() => onChange(selected.filter((item) => item !== name).join('、'))}
                >
                  <Icon name="circle-alert" />
                  <View className="choice-copy">
                    <Text>{name}</Text>
                    <Text className="choice-meta">未在选项库中，点击移除</Text>
                  </View>
                  <View className="choice-check checked">
                    <Icon name="check-white" />
                  </View>
                </Button>
              ))}
              {visible.map((item) => {
                const checked = selected.includes(item.name)
                return (
                  <Button
                    key={item.id}
                    className={'choice-card ' + (checked ? 'selected' : '')}
                    aria-label={item.name + (checked ? '，已选择' : '，未选择')}
                    onClick={() =>
                      onChange(
                        (checked
                          ? selected.filter((name) => name !== item.name)
                          : [...selected, item.name]
                        ).join('、')
                      )
                    }
                  >
                    <Icon name={item.kind === 'allergen' ? 'leaf' : 'carrot'} />
                    <View className="choice-copy">
                      <Text>{item.name}</Text>
                      <Text className="choice-meta">{item.aliases.join('、') || '自定义选项'}</Text>
                    </View>
                    <View className={'choice-check ' + (checked ? 'checked' : '')}>
                      {checked && <Icon name="check-white" />}
                    </View>
                  </Button>
                )
              })}
            </View>
            {!visible.length && !unlisted.length && (
              <Text tone="secondary">没有找到，可以到选项库新增。</Text>
            )}
          </ScrollView>
          {onManage && (
            <UiButton variant="ghost" onClick={onManage}>
              没有想选的？新增一项
            </UiButton>
          )}
        </BottomSheet>
      )}
    </View>
  )
}
