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
  const [initialValue] = useState<T>(() =>
    typeof initial === 'function' ? (initial as () => T)() : initial
  )
  const base = useRef(initialValue)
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
  function read() {
    try {
      return restoreDraft(Taro.getStorageSync(key), base.current, Date.now())
    } catch {
      return { value: base.current, at: Date.now(), revision }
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
    setState({ key, draft: { value: base.current, at: Date.now(), revision } })
  }
  return [
    current.value,
    set,
    clear,
    current.revision !== undefined && revision !== undefined && current.revision !== revision,
  ]
}
