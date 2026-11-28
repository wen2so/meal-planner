import { Text } from './ui'
import { View, Input, Button } from '@tarojs/components'
import { useState } from 'react'
import { Icon } from './Icon'
import { inputTags, memberConstraints } from '../domain/foods'

/** UI 层收紧标签数量，避免表单被超长标签撑开；服务端边界保持不变。 */
export const TAG_UI_LIMIT = 20
export const TAG_UI_LENGTH = 24

/**
 * 标签编辑：已选项和输入框在同一容器内，常用项只显示还没添加的内容。
 * 由表单持有标签和未添加文字，保存与点击加号使用同一份输入。
 */
export function TagInput({
  values,
  draft,
  onChange,
  onDraft,
  options = [],
  allergen = false,
  avoid = false,
  focus = false,
  placeholder = '',
}: {
  values: string[]
  draft: string
  onChange: (values: string[]) => void
  onDraft: (draft: string) => void
  options?: string[]
  allergen?: boolean
  avoid?: boolean
  focus?: boolean
  placeholder?: string
}) {
  const [error, setError] = useState('')
  const review =
    allergen || avoid
      ? values.filter(
          (tag) =>
            memberConstraints({
              allergies: allergen ? [tag] : [],
              avoids: avoid ? [tag] : [],
              preferences: [],
            })[0]?.status === 'needs_review'
        )
      : []
  function add(input = draft) {
    const next = [
      ...new Set([
        ...values,
        ...inputTags(input, allergen ? 'allergen' : avoid ? 'avoid' : 'plain'),
      ]),
    ]
    if (next.length > TAG_UI_LIMIT || next.some((tag) => tag.length > TAG_UI_LENGTH)) {
      setError(`最多 ${TAG_UI_LIMIT} 项，每项不超过 ${TAG_UI_LENGTH} 字`)
      return
    }
    setError('')
    onChange(next)
    onDraft('')
  }
  const available = options.filter((tag) => !values.includes(tag))
  return (
    <View className="tag-input">
      <View className="token-input">
        <View className="token-input-values">
          {values.map((tag) => (
            <View
              className={'token-input-chip' + (review.includes(tag) ? ' needs-review' : '')}
              key={tag}
            >
              <Text>{tag}</Text>
              <Button
                className="icon-btn"
                aria-label={'删除标签' + tag}
                onClick={() => {
                  setError('')
                  onChange(values.filter((s) => s !== tag))
                }}
              >
                <Icon name="x" />
              </Button>
            </View>
          ))}
          <View className="token-input-entry">
            <Input
              className="text-field"
              value={draft}
              placeholder={placeholder || '输入一项'}
              placeholderClass="input-placeholder"
              maxlength={100}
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
              className="icon-btn icon-btn-secondary"
              aria-label="添加标签"
              disabled={!draft.trim()}
              onClick={() => add()}
            >
              <Icon name="plus" />
            </Button>
          </View>
        </View>
        <Text className="token-input-hint">
          已添加 {values.length} 项 · 按完成键或点 + 添加；保存时，输入框里还没添加的文字也算进去。
        </Text>
      </View>
      {review.length > 0 && (
        <Text type="supporting" tone="warning">
          有 {review.length}{' '}
          项认不出来，会影响带禁忌家人的推荐和点菜。换成常见的食材或过敏原名称就行。
        </Text>
      )}
      {!!error && (
        <Text type="supporting" tone="error">
          {error}
        </Text>
      )}
      {available.length > 0 && (
        <View className="token-suggest">
          <Text type="supporting">常用</Text>
          <View className="token-suggest-list">
            {available.map((tag) => (
              <Button key={tag} className="token-suggest-chip" onClick={() => add(tag)}>
                <Icon name="plus" />
                <Text>{tag}</Text>
              </Button>
            ))}
          </View>
        </View>
      )}
    </View>
  )
}
