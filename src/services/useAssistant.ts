import { useEffect, useRef, useState } from 'react'
import { useDidShow, useDidHide } from '@tarojs/taro'
import { usePlanner, useSpace } from './context'
import { useScopedState } from './useScopedState'
import { assistantContext } from '../domain/assistant'
import type { AssistantInput, AssistantTask } from '../domain/assistant'
import { stableJson } from '../domain/commands'

/** 只轮询当前任务；重复打开复用缓存，旧餐桌或旧请求的回调不能覆盖新结果。 */
export function useAssistant(input: AssistantInput, automatic = false) {
  const p = usePlanner(),
    s = useSpace()
  const [saved, setSaved, clearSaved] = useScopedState<{
    key: string
    task: AssistantTask | null
    lastDone?: AssistantTask
  }>('assistant:' + input.kind + ':' + (input.mealId || 'new'), { key: '', task: null })
  const [error, setError] = useState(''),
    [starting, setStarting] = useState(false)
  const sequence = useRef(0),
    mounted = useRef(true),
    visible = useRef(true),
    attempted = useRef('')
  const scope = p.session.actorId + ':' + s.id,
    scopeRef = useRef(scope)
  scopeRef.current = scope
  let key: string
  try {
    key = stableJson({ input, context: assistantContext(s, p.session.actorId, input, Date.now()) })
  } catch {
    key = stableJson(input)
  }
  const keyRef = useRef(key)
  keyRef.current = key
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      sequence.current++
    }
  }, [])
  useDidShow(() => {
    visible.current = true
  })
  useDidHide(() => {
    visible.current = false
  })
  async function start(override: Partial<AssistantInput> = {}) {
    const seq = ++sequence.current,
      requestedScope = scope,
      requestedKey = key
    setStarting(true)
    setError('')
    attempted.current = key
    try {
      const task = await p.client.startAssistantTask({ ...input, ...override })
      if (
        mounted.current &&
        sequence.current === seq &&
        scopeRef.current === requestedScope &&
        keyRef.current === requestedKey
      )
        setSaved({
          key: requestedKey,
          task,
          lastDone: saved.task?.status === 'done' ? saved.task : saved.lastDone,
        })
    } catch (e) {
      if (mounted.current && sequence.current === seq && scopeRef.current === requestedScope)
        setError((e as Error).message)
    } finally {
      if (mounted.current && sequence.current === seq) setStarting(false)
    }
  }
  useEffect(() => {
    if (automatic && saved.key !== key && attempted.current !== key) void start()
  }, [key, automatic])
  useEffect(() => {
    if (saved.task?.status !== 'running' || saved.key !== key) return
    let current = true
    const poll = async () => {
      if (!visible.current) return
      try {
        const task = await p.client.getAssistantTask(saved.task!.id)
        if (current && keyRef.current === key)
          setSaved({ key, task, lastDone: task.status === 'done' ? task : saved.lastDone })
      } catch (e) {
        if (current) setError((e as Error).message)
      }
    }
    const timer = setInterval(() => void poll(), 2000)
    void poll()
    return () => {
      current = false
      clearInterval(timer)
    }
  }, [saved.task?.id, saved.task?.status, key])
  return {
    task: saved.task,
    previous: saved.task?.status === 'done' ? saved.task : saved.lastDone,
    stale: saved.key !== key,
    loading: starting || (saved.key === key && saved.task?.status === 'running'),
    error: error || (saved.task?.status === 'failed' ? saved.task.message || '暂时没能完成' : ''),
    start,
    clear: () => {
      sequence.current++
      attempted.current = ''
      clearSaved()
      setError('')
      setStarting(false)
    },
  }
}
