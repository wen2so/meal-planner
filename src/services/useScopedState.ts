import { useContext, useRef, useState } from 'react'
import type { SetStateAction, Dispatch } from 'react'
import Taro from '@tarojs/taro'
import { Planner } from './context'
import { draftKey, restoreDraft } from './draft-data'

/** 按用户、餐桌及对象隔离输入，写入失败时继续保留本次界面状态。 */
export function useScopedState<T>(
  field: string,
  initial: T | (() => T),
  revision?: number
): [T, Dispatch<SetStateAction<T>>, () => void, boolean] {
  const context = useContext(Planner)
  const object = context
    ? context.screen +
      ':' +
      (context.screen === 'detail'
        ? context.dishId
        : ['meal', 'cooking', 'shopping', 'complete'].includes(context.screen)
          ? context.mealId
          : '')
    : 'app'
  const key = context
    ? draftKey(context.session.actorId, context.session.activeSpaceId, object, field)
    : ''
  const base = useRef<{ key: string; value: T }>()
  if (!base.current || base.current.key !== key)
    base.current = { key, value: typeof initial === 'function' ? (initial as () => T)() : initial }
  // 页面在切换餐桌或餐次后可能继续挂载，默认值也必须跟随归属重新取值。
  const initialValue = base.current.value
  function read() {
    try {
      let stored = Taro.getStorageSync(key)
      if (!stored && context?.screen === 'edit') {
        const objects = context.dishId
          ? ['detail:' + context.dishId]
          : ['menu:', 'home:', 'recognition:']
        for (const previous of objects) {
          const oldKey = draftKey(
            context.session.actorId,
            context.session.activeSpaceId,
            previous,
            field
          )
          const old = Taro.getStorageSync(oldKey)
          if (old) {
            stored = old
            Taro.setStorageSync(key, old)
            break
          }
        }
      }
      return restoreDraft(stored, initialValue, Date.now())
    } catch {
      return { value: initialValue, at: Date.now(), revision }
    }
  }
  const [state, setState] = useState(() => ({ key, draft: read() }))
  const current = state.key === key ? state.draft : read()
  const set: Dispatch<SetStateAction<T>> = (next) => {
    setState((old) => {
      const previous = old.key === key ? old.draft : read()
      const value = typeof next === 'function' ? (next as (old: T) => T)(previous.value) : next
      const draft = { value, at: Date.now(), revision: previous.revision ?? revision }
      try {
        if (key) Taro.setStorageSync(key, draft)
      } catch {
        /* 不让本机空间不足打断编辑 */
      }
      return { key, draft }
    })
  }
  function clear() {
    try {
      if (key) Taro.removeStorageSync(key)
    } catch {
      /* 保留当前可用流程 */
    }
    setState({ key, draft: { value: initialValue, at: Date.now(), revision } })
  }
  return [
    current.value,
    set,
    clear,
    current.revision !== undefined && revision !== undefined && current.revision !== revision,
  ]
}
