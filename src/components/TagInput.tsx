import { View, Text, Input, Button } from '@tarojs/components'
import { useState } from 'react'
import { Icon } from './Icon'
import { inputTags, memberConstraints } from '../domain/foods'
import { INPUT_LIMITS as L } from '../domain/validation'

/** 由表单持有标签和未添加文字，保存与点击加号使用同一份输入。 */
export function TagInput({
  values,
  draft,
  onChange,
  onDraft,
  options = [],
  allergen = false,
  avoid = false,
  focus = false,
}: {
  values: string[]
  draft: string
  onChange: (values: string[]) => void
  onDraft: (draft: string) => void
  options?: string[]
  allergen?: boolean
  avoid?: boolean
  focus?: boolean
}) {
  const [error, setError] = useState('')
  function add(input = draft) {
    const next = [
      ...new Set([
        ...values,
        ...inputTags(input, allergen ? 'allergen' : avoid ? 'avoid' : 'plain'),
      ]),
    ]
    if (next.length > L.tags || next.some((tag) => tag.length > L.tagLength)) {
      setError(`最多 ${L.tags} 项，每项不超过 ${L.tagLength} 字`)
      return
    }
    setError('')
    onChange(next)
    onDraft('')
  }
  return (
    <View className="tag-input">
      <View className="tag-input-values">
        {values.map((tag) => (
          <View className="tag-input-chip" key={tag}>
            <Text>
              {tag}
              {(allergen || avoid) &&
              memberConstraints({
                allergies: allergen ? [tag] : [],
                avoids: avoid ? [tag] : [],
                preferences: [],
              })[0]?.status === 'needs_review'
                ? ' · 待核对'
                : ''}
            </Text>
            <Button
              className="icon-button"
              ariaLabel={'删除标签' + tag}
              onClick={() => onChange(values.filter((s) => s !== tag))}
            >
              <Icon name="x" className="inline-icon" />
            </Button>
          </View>
        ))}
      </View>
      <View className="tag-input-entry">
        <Input
          className="form-input"
          value={draft}
          placeholder="输入一项"
          maxlength={-1}
          confirmType="done"
          focus={focus}
          cursorSpacing={24}
          adjustPosition
          onInput={(e) => {
            setError('')
            onDraft(e.detail.value)
          }}
          onConfirm={(e) => add(e.detail.value)}
        />
        <Button
          className="icon-button tag-add"
          ariaLabel="添加标签"
          disabled={!draft.trim()}
          onClick={() => add()}
        >
          <Icon name="plus" />
        </Button>
      </View>
      {error && <Text className="field-error">{error}</Text>}
      {!!options.length && (
        <View className="filter-row">
          {options.map((tag) => (
            <Button
              key={tag}
              className={'filter ' + (values.includes(tag) ? 'selected' : '')}
              onClick={() =>
                onChange(values.includes(tag) ? values.filter((s) => s !== tag) : [...values, tag])
              }
            >
              {tag}
            </Button>
          ))}
        </View>
      )}
    </View>
  )
}
