import { PropsWithChildren, ReactNode, useRef, useState, useEffect } from 'react'
import { View, Text, Button, Input, Textarea, Switch, Picker } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { Icon } from './Icon'
import type { IconName } from './Icon'
import { TagInput, TAG_UI_LIMIT, TAG_UI_LENGTH } from './TagInput'
import { inputTags } from '../domain/foods'
import { useScopedState } from '../services/useScopedState'
import type { DietOption } from '../domain/diet'
import { MultiChoice } from './MultiChoice'

let overlayCount = 0
let lastToast = { title: '', at: 0 }
export const notify = (title: string) => {
  const now = Date.now()
  if (title === lastToast.title && now - lastToast.at < 800) return
  lastToast = { title, at: now }
  void Taro.showToast({ title, icon: 'none', duration: 2500 })
}
export async function confirm(title: string, content: string) {
  return (await Taro.showModal({ title, content, confirmColor: '#b05b40' })).confirm
}
/** 失败提示常驻页面，并给出明确的下一步动作，不再只靠一闪而过的 toast。 */
export function ErrorBanner({
  message,
  actionLabel,
  onAction,
}: {
  message: string
  actionLabel?: string
  onAction?: () => void
}) {
  if (!message) return null
  return (
    <View className="error-banner">
      <Text className="error-banner-text">{message}</Text>
      {actionLabel && onAction && <Link onClick={onAction}>{actionLabel}</Link>}
    </View>
  )
}
function safeAction(action: () => void | Promise<unknown>) {
  try {
    void Promise.resolve(action()).catch((e) => notify((e as Error).message))
  } catch (e) {
    void notify((e as Error).message)
  }
}
export function Primary({
  children,
  onClick,
  disabled = false,
  className = '',
}: PropsWithChildren<{ onClick: () => void; disabled?: boolean; className?: string }>) {
  return (
    <Button
      className={'primary ' + className}
      disabled={disabled}
      onClick={() => safeAction(onClick)}
    >
      <View className="primary-face">{children}</View>
    </Button>
  )
}
export function Link({
  children,
  onClick,
  className = '',
  disabled = false,
}: PropsWithChildren<{ onClick: () => void; className?: string; disabled?: boolean }>) {
  return (
    <Button
      className={'link-button ' + className}
      disabled={disabled}
      onClick={() => safeAction(onClick)}
    >
      {children}
    </Button>
  )
}
export function NavLink({ children, onClick }: PropsWithChildren<{ onClick: () => void }>) {
  return (
    <Link onClick={onClick}>
      {children}
      <Icon name="chevron-right" className="link-icon" />
    </Link>
  )
}
export function Tag({
  children,
  warm = false,
  icon,
}: PropsWithChildren<{ warm?: boolean; icon?: IconName }>) {
  return (
    <View className={'tag ' + (warm ? 'warm' : '')}>
      {icon && <Icon name={icon} className="tag-icon" />}
      <Text>{children}</Text>
    </View>
  )
}
export function SrOnly({ children }: PropsWithChildren) {
  return <Text className="sr-only">{children}</Text>
}
export function Empty({
  title,
  description,
  action,
  icon = 'sprout',
}: {
  title: string
  description?: string
  action?: { label: string; onClick: () => void }
  icon?: IconName
}) {
  return (
    <View className="empty">
      <Icon name={icon} className="empty-icon" />
      <Text className="section-title">{title}</Text>
      <Text className="muted">{description}</Text>
      {action && <Primary onClick={action.onClick}>{action.label}</Primary>}
    </View>
  )
}
export interface Field {
  key: string
  label: string
  value?: string
  type?:
    | 'text'
    | 'number'
    | 'digit'
    | 'textarea'
    | 'boolean'
    | 'date'
    | 'select'
    | 'tags'
    | 'choices'
  allergen?: boolean
  avoid?: boolean
  placeholder?: string
  required?: boolean
  options?: string[]
  choices?: DietOption[]
  manageChoices?: () => void
  collapsible?: boolean
  help?: string
  maxLength?: number
  counter?: (value: string) => string
  minToday?: boolean
  validate?: (value: string, values: Record<string, string>) => string | undefined
}
function todayString() {
  return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
}
export function FormSheet({
  title,
  fields,
  submit,
  onClose,
  onSubmit,
  description,
  header,
  render,
  dirty = false,
  reviewToken,
  reviewInvalid = false,
  draftScope = '',
  baseRevision,
  headerPosition = 0,
  fullPage = false,
  foldAfter,
  foldLabel = '更多信息',
  onDiscard,
  actions,
}: {
  title: string
  fields: Field[]
  submit: string
  description?: string
  header?: ReactNode
  render?: (
    values: Record<string, string>,
    setValues: (next: Record<string, string>) => void
  ) => ReactNode
  dirty?: boolean
  reviewToken?: string
  reviewInvalid?: boolean
  draftScope?: string
  baseRevision?: number
  headerPosition?: number
  fullPage?: boolean
  foldAfter?: number
  foldLabel?: string
  onDiscard?: () => void
  actions?: ReactNode
  onClose: () => void
  onSubmit: (values: Record<string, string>) => void | Promise<void>
}) {
  useEffect(() => {
    if (fullPage) return
    overlayCount++
    Taro.eventCenter.trigger('planner:overlay', true)
    return () => {
      overlayCount--
      Taro.eventCenter.trigger('planner:overlay', overlayCount > 0)
    }
  }, [fullPage])
  const initialRef = useRef<Record<string, string>>(
    Object.fromEntries(fields.map((f) => [f.key, f.value || '']))
  )
  const [values, setValues, clearValues, staleDraft] = useScopedState<Record<string, string>>(
    'form:' + title + ':' + draftScope,
    () => ({ ...initialRef.current }),
    baseRevision
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [tagDrafts, setTagDrafts, clearTags] = useScopedState<Record<string, string>>(
    'tags:' + title + ':' + draftScope,
    {}
  )
  const lastReviewToken = useRef(reviewToken)
  const firstReview = useRef(true)
  useEffect(() => {
    if (lastReviewToken.current !== reviewToken || (firstReview.current && reviewInvalid)) {
      setValues((old) => ({ ...old, verified: 'no' }))
      lastReviewToken.current = reviewToken
    }
    firstReview.current = false
  }, [reviewToken, reviewInvalid])
  const [focusKey, setFocusKey] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [openFields, setOpenFields] = useState<Record<string, boolean>>({})
  const [saving, setSaving] = useState(false),
    savingRef = useRef(false)
  const changed =
    dirty ||
    Object.values(tagDrafts).some(Boolean) ||
    fields.some((f) => (values[f.key] || '') !== (initialRef.current[f.key] || ''))
  const errorCount = Object.values(errors).filter(Boolean).length
  async function attemptClose() {
    if (savingRef.current) return
    if (changed) void notify('已保留草稿，下次打开还能继续')
    onClose()
  }
  async function save() {
    if (savingRef.current) return
    if (
      staleDraft &&
      !(await confirm(
        '配方已更新',
        '已保留你的输入，请对照字段旁的最新内容核对。确认已核对后再保存。'
      ))
    )
      return
    const next: Record<string, string> = {}
    const submitted = { ...values }
    fields
      .filter((f) => f.type === 'tags')
      .forEach((f) => {
        const tags = inputTags(
          [values[f.key], tagDrafts[f.key]].filter(Boolean).join('、'),
          f.allergen ? 'allergen' : f.avoid ? 'avoid' : 'plain'
        )
        if (tags.length > TAG_UI_LIMIT || tags.some((tag) => tag.length > TAG_UI_LENGTH))
          next[f.key] = `最多 ${TAG_UI_LIMIT} 项，每项不超过 ${TAG_UI_LENGTH} 字`
        submitted[f.key] = [...new Set(tags)].join('、')
      })
    fields.forEach((f) => {
      const value = submitted[f.key] || ''
      if (f.required && !value.trim()) next[f.key] = '请填写' + f.label
      else if (f.maxLength && value.trim().length > f.maxLength)
        next[f.key] = `${f.label}不能超过 ${f.maxLength} 字`
      else if (f.validate) {
        const message = f.validate(value, values)
        if (message) next[f.key] = message
      }
    })
    setErrors(next)
    const first = fields.find((f) => next[f.key])
    if (first) {
      if (!['select', 'date', 'boolean'].includes(first.type || 'text')) setFocusKey(first.key)
      void notify('请检查' + first.label)
      return
    }
    savingRef.current = true
    setSaving(true)
    try {
      await onSubmit(submitted)
      clearValues()
      clearTags()
    } catch (e) {
      void notify((e as Error).message)
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }
  function update(key: string, value: string) {
    setValues((current) => ({
      ...current,
      [key]: value,
      ...(['steps', 'allergens'].includes(key) && fields.some((field) => field.key === 'verified')
        ? { verified: 'no' }
        : {}),
    }))
    if (errors[key]) setErrors((current) => ({ ...current, [key]: '' }))
  }
  return (
    <View
      className={fullPage ? 'form-page' : 'sheet-mask'}
      onClick={fullPage ? undefined : () => void attemptClose()}
    >
      <View className={fullPage ? 'form-page-inner' : 'sheet'} onClick={(e) => e.stopPropagation()}>
        <View className="sheet-body">
          <View className="sheet-handle" />
          <View className="row between">
            <Text className="sheet-title">{title}</Text>
            {actions}
            {!fullPage && (
              <Button className="icon-button close-button" onClick={() => void attemptClose()}>
                <Icon name="x" className="inline-icon" />
                <SrOnly>关闭</SrOnly>
              </Button>
            )}
          </View>
          {description && <Text className="muted">{description}</Text>}
          {headerPosition === 0 && header}
          <View className="sheet-fields">
            {fields.map((f, index) => {
              if (foldAfter !== undefined && index >= foldAfter && !expanded && !errorCount)
                return null
              const options =
                f.options && !f.options.includes(values[f.key] || '')
                  ? [values[f.key], ...f.options].filter(Boolean)
                  : f.options || []
              const collapsed = !!f.collapsible && !openFields[f.key] && !errors[f.key]
              return (
                <View
                  className={'field' + (f.type === 'boolean' ? ' switch-field' : '')}
                  key={f.key}
                >
                  {f.collapsible ? (
                    <Button
                      className="form-fold-heading"
                      onClick={() =>
                        setOpenFields((current) => ({ ...current, [f.key]: !current[f.key] }))
                      }
                    >
                      <Text>{f.label}</Text>
                      <Icon name="chevron-down" />
                    </Button>
                  ) : (
                    f.type !== 'boolean' && (
                      <Text className="field-label">
                        {f.label}
                        {f.required ? ' *' : ''}
                      </Text>
                    )
                  )}
                  {!collapsed && (
                    <>
                      {f.type === 'choices' ? (
                        <MultiChoice
                          label={f.label}
                          value={values[f.key] || ''}
                          options={f.choices || []}
                          onChange={(value) => update(f.key, value)}
                          onManage={f.manageChoices}
                        />
                      ) : f.type === 'tags' ? (
                        <TagInput
                          values={inputTags(
                            values[f.key] || '',
                            f.allergen ? 'allergen' : f.avoid ? 'avoid' : 'plain'
                          )}
                          draft={tagDrafts[f.key] || ''}
                          onChange={(tags) => update(f.key, tags.join('、'))}
                          onDraft={(draft) => setTagDrafts((old) => ({ ...old, [f.key]: draft }))}
                          options={f.options}
                          allergen={f.allergen}
                          avoid={f.avoid}
                          focus={focusKey === f.key}
                          placeholder={f.placeholder}
                        />
                      ) : f.type === 'boolean' ? (
                        <View className="switch-row">
                          <Text className="field-label switch-label">
                            {f.label}
                            {f.required ? ' *' : ''}
                          </Text>
                          <Switch
                            checked={values[f.key] === 'yes'}
                            color="#b05b40"
                            onChange={(e) => update(f.key, e.detail.value ? 'yes' : 'no')}
                          />
                        </View>
                      ) : f.type === 'select' ? (
                        <Picker
                          mode="selector"
                          range={options}
                          value={Math.max(0, options.indexOf(values[f.key] || ''))}
                          onChange={(e) => update(f.key, options[Number(e.detail.value)] || '')}
                        >
                          <View className="form-input picker-input">
                            <Text>{values[f.key] || f.placeholder || '请选择'}</Text>
                            <Icon name="chevron-down" className="picker-arrow" />
                          </View>
                        </Picker>
                      ) : f.type === 'date' ? (
                        <View className="picker-row">
                          <Picker
                            mode="date"
                            value={values[f.key] || todayString()}
                            start={f.minToday ? todayString() : undefined}
                            onChange={(e) => update(f.key, String(e.detail.value))}
                          >
                            <View className="form-input picker-input">
                              <Text>{values[f.key] || '未设置'}</Text>
                              <Icon name="chevron-down" className="picker-arrow" />
                            </View>
                          </Picker>
                          {!f.required && values[f.key] && (
                            <Button
                              className="link-button date-clear"
                              onClick={() => update(f.key, '')}
                            >
                              清除
                            </Button>
                          )}
                        </View>
                      ) : f.type === 'textarea' ? (
                        <Textarea
                          className="form-input textarea"
                          maxlength={-1}
                          value={values[f.key]}
                          placeholder={f.placeholder}
                          placeholderClass="input-placeholder"
                          cursorSpacing={24}
                          adjustPosition
                          focus={focusKey === f.key}
                          onInput={(e) => update(f.key, e.detail.value)}
                        />
                      ) : (
                        <Input
                          className="form-input"
                          type={f.type || 'text'}
                          maxlength={500}
                          value={values[f.key]}
                          placeholder={f.placeholder}
                          placeholderClass="input-placeholder"
                          cursorSpacing={24}
                          adjustPosition
                          focus={focusKey === f.key}
                          onBlur={() => setFocusKey('')}
                          onInput={(e) => update(f.key, e.detail.value)}
                        />
                      )}
                      {f.help && <Text className="field-help">{f.help}</Text>}
                      {f.type === 'tags' && f.manageChoices && (
                        <Link onClick={f.manageChoices}>管理全部标签</Link>
                      )}
                      {f.counter ? (
                        <Text className="field-help">{f.counter(values[f.key] || '')}</Text>
                      ) : f.maxLength ? (
                        <Text className="field-help">
                          {(values[f.key] || '').trim().length}/{f.maxLength}
                        </Text>
                      ) : null}
                      {staleDraft && f.value !== values[f.key] && (
                        <Text className="field-help">最新内容：{f.value || '未填写'}</Text>
                      )}
                      {errors[f.key] && <Text className="field-error">{errors[f.key]}</Text>}
                    </>
                  )}
                  {headerPosition === index + 1 && header}
                </View>
              )
            })}
          </View>
          {foldAfter !== undefined && (
            <Link onClick={() => setExpanded(!expanded)}>
              {expanded ? '收起更多信息' : foldLabel}
            </Link>
          )}
          {render?.(values, setValues)}
        </View>
        <View className="sheet-footer">
          {errorCount > 0 && (
            <Text className="field-error footer-error">还有 {errorCount} 项需要检查</Text>
          )}
          <Primary onClick={save} disabled={saving}>
            {saving ? '保存中…' : submit}
          </Primary>
          {changed && (
            <Link
              className="danger-link"
              onClick={async () => {
                if (savingRef.current || !(await confirm('放弃这份草稿', '已填写的内容将清除。')))
                  return
                clearValues()
                clearTags()
                onDiscard?.()
                onClose()
              }}
            >
              放弃草稿
            </Link>
          )}
          <View className="safe-bottom" />
        </View>
      </View>
    </View>
  )
}
