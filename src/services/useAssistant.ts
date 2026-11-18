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
    [notice, setNotice] = useState(''),
    [starting, setStarting] = useState(false),
    [elapsed, setElapsed] = useState(0)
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
  /** 返回新任务，调用方可以据此把上次的核对草稿迁到新任务，避免重跑丢输入。 */
  async function start(override: Partial<AssistantInput> = {}): Promise<AssistantTask | null> {
    const seq = ++sequence.current,
      requestedScope = scope,
      requestedKey = key
    setStarting(true)
    setError('')
    setNotice('')
    setElapsed(0)
    attempted.current = key
    let created: AssistantTask | null = null
    try {
      const task = await p.client.startAssistantTask({ ...input, ...override })
      if (
        mounted.current &&
        sequence.current === seq &&
        scopeRef.current === requestedScope &&
        keyRef.current === requestedKey
      ) {
        created = task
        setSaved({
          key: requestedKey,
          task,
          lastDone: saved.task?.status === 'done' ? saved.task : saved.lastDone,
        })
      }
    } catch (e) {
      if (mounted.current && sequence.current === seq && scopeRef.current === requestedScope)
        setError((e as Error).message)
    } finally {
      if (mounted.current && sequence.current === seq) setStarting(false)
    }
    return created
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
  const loading = starting || (saved.key === key && saved.task?.status === 'running')
  useEffect(() => {
    if (!loading) {
      setElapsed(0)
      return
    }
    const began = Date.now()
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - began) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [loading])
  return {
    task: saved.task,
    previous: saved.task?.status === 'done' ? saved.task : saved.lastDone,
    stale: saved.key !== key,
    loading,
    elapsed,
    notice,
    error:
      error ||
      (saved.task?.status === 'failed' ? saved.task.message || '这次没生成出来，可以再试一次' : ''),
    start,
    refresh: () => start({ retry: true }),
    /** 取消只停止本机轮询与展示；服务端任务仍会完成，不额外消耗额度。 */
    cancel: () => {
      sequence.current++
      attempted.current = ''
      setSaved((old) => ({
        key,
        task: null,
        lastDone: old.task?.status === 'done' ? old.task : old.lastDone,
      }))
      setStarting(false)
      setError('')
      setNotice('已取消，你填的内容还在')
    },
    clear: () => {
      sequence.current++
      attempted.current = ''
      clearSaved()
      setError('')
      setNotice('')
      setStarting(false)
    },
  }
}
