import { useState, PropsWithChildren } from 'react'
import { View, Text, Button, Input, Textarea } from '@tarojs/components'
import Taro from '@tarojs/taro'

export const notify = (title: string) => Taro.showToast({ title, icon: 'none', duration: 2500 })
export async function confirm(title: string, content: string) { return (await Taro.showModal({ title, content, confirmColor: '#345d43' })).confirm }
export function Primary({ children, onClick, disabled = false, className = '' }: PropsWithChildren<{ onClick: () => void; disabled?: boolean; className?: string }>) { return <Button className={'primary '+className} disabled={disabled} onClick={onClick}>{children}</Button> }
export function Link({ children, onClick }: PropsWithChildren<{ onClick: () => void }>) { return <Button className='link-button' onClick={onClick}>{children}</Button> }
export function Tag({ children, warm = false }: PropsWithChildren<{ warm?: boolean }>) { return <Text className={'tag '+(warm?'warm':'')}>{children}</Text> }
export function Empty({ title, description, action }: { title: string; description?: string; action?: { label: string; onClick: () => void } }) { return <View className='empty'><Text className='empty-icon'>♧</Text><Text className='section-title'>{title}</Text><Text className='muted'>{description}</Text>{action && <Primary onClick={action.onClick}>{action.label}</Primary>}</View> }
export interface Field { key: string; label: string; value?: string; type?: 'text'|'number'|'digit'|'textarea'; placeholder?: string; required?: boolean }
export function FormSheet({ title, fields, submit, onClose, onSubmit, description }: { title: string; fields: Field[]; submit: string; description?: string; onClose: () => void; onSubmit: (values: Record<string,string>) => void|Promise<void> }) {
  const [values, setValues] = useState<Record<string,string>>(() => Object.fromEntries(fields.map(f => [f.key, f.value || ''])))
  const [saving, setSaving] = useState(false)
  async function save() { if (saving) return; if (fields.some(f => f.required && !values[f.key]?.trim())) return void notify('请填写必填信息'); setSaving(true); try { await onSubmit(values) } catch (e) { void notify((e as Error).message) } finally { setSaving(false) } }
  return <View className='sheet-mask' onClick={onClose}><View className='sheet' onClick={e => e.stopPropagation()}><View className='sheet-handle'/><View className='row between'><Text className='sheet-title'>{title}</Text><Button className='icon-button' onClick={onClose}>×</Button></View>{description && <Text className='muted'>{description}</Text>}<View className='sheet-fields'>{fields.map(f => <View className='field' key={f.key}><Text className='field-label'>{f.label}{f.required?' *':''}</Text>{f.type === 'textarea'?<Textarea className='form-input textarea' maxlength={6000} value={values[f.key]} placeholder={f.placeholder} onInput={e => setValues({ ...values, [f.key]: e.detail.value })}/>:<Input className='form-input' type={f.type || 'text'} maxlength={500} value={values[f.key]} placeholder={f.placeholder} onInput={e => setValues({ ...values, [f.key]: e.detail.value })}/>}</View>)}</View><Primary onClick={save} disabled={saving}>{saving?'保存中…':submit}</Primary></View></View>
}
