import { useState, useRef, PropsWithChildren, ReactNode } from 'react'
import { View, Text, Button, Input, Textarea, Switch } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { Icon } from './Icon'
import type { IconName } from './Icon'

export const notify = (title: string) => Taro.showToast({ title, icon: 'none', duration: 2500 })
export async function confirm(title: string, content: string) {
  return (await Taro.showModal({ title, content, confirmColor: '#345d43' })).confirm
}
function safeAction(action: () => void) {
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
      {children}
    </Button>
  )
}
export function Link({ children, onClick }: PropsWithChildren<{ onClick: () => void }>) {
  return (
    <Button className="link-button" onClick={() => safeAction(onClick)}>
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
export function Empty({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: { label: string; onClick: () => void }
}) {
  return (
    <View className="empty">
      <Icon name="sprout" className="empty-icon" />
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
  type?: 'text' | 'number' | 'digit' | 'textarea' | 'boolean'
  placeholder?: string
  required?: boolean
}
export function FormSheet({
  title,
  fields,
  submit,
  onClose,
  onSubmit,
  description,
  header,
}: {
  title: string
  fields: Field[]
  submit: string
  description?: string
  header?: ReactNode
  onClose: () => void
  onSubmit: (values: Record<string, string>) => void | Promise<void>
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.key, f.value || '']))
  )
  const [saving, setSaving] = useState(false),
    savingRef = useRef(false)
  async function save() {
    if (savingRef.current) return
    if (fields.some((f) => f.required && !values[f.key]?.trim()))
      return void notify('请填写必填信息')
    savingRef.current = true
    setSaving(true)
    try {
      await onSubmit(values)
    } catch (e) {
      void notify((e as Error).message)
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }
  return (
    <View className="sheet-mask" onClick={onClose}>
      <View className="sheet" onClick={(e) => e.stopPropagation()}>
        <View className="sheet-handle" />
        <View className="row between">
          <Text className="sheet-title">{title}</Text>
          <Button className="icon-button close-button" onClick={onClose}>
            <Icon name="x" className="inline-icon" />
          </Button>
        </View>
        {description && <Text className="muted">{description}</Text>}
        {header}
        <View className="sheet-fields">
          {fields.map((f) => (
            <View className="field" key={f.key}>
              <Text className="field-label">
                {f.label}
                {f.required ? ' *' : ''}
              </Text>
              {f.type === 'boolean' ? (
                <Switch
                  checked={values[f.key] === 'yes'}
                  color="#345d43"
                  onChange={(e) => setValues({ ...values, [f.key]: e.detail.value ? 'yes' : 'no' })}
                />
              ) : f.type === 'textarea' ? (
                <Textarea
                  className="form-input textarea"
                  maxlength={6000}
                  value={values[f.key]}
                  placeholder={f.placeholder}
                  onInput={(e) => setValues({ ...values, [f.key]: e.detail.value })}
                />
              ) : (
                <Input
                  className="form-input"
                  type={f.type || 'text'}
                  maxlength={500}
                  value={values[f.key]}
                  placeholder={f.placeholder}
                  onInput={(e) => setValues({ ...values, [f.key]: e.detail.value })}
                />
              )}
            </View>
          ))}
        </View>
        <Primary onClick={save} disabled={saving}>
          {saving ? '保存中…' : submit}
        </Primary>
      </View>
    </View>
  )
}
