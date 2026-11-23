import { PropsWithChildren, useState, useRef, useEffect, createContext, useContext } from 'react'
import Taro, { useDidShow, useDidHide } from '@tarojs/taro'
import { Planner } from './context'
import type { RecognitionDraft, Screen } from './context'
import type { Session } from './session'
import { RemoteClient } from './remote'
import { cleanupSavedPhotos } from './photos'
import { ROUTES, TAB_SCREENS, routeUrl } from './navigation'
import { notify } from '../components/ui'

export const PlannerBoot = createContext({ ready: false, error: '', reload: async () => {} })
export const usePlannerBoot = () => useContext(PlannerBoot)

/** 应用只维护一份会话和轮询；原生页面仅提供各自的对象上下文。 */
export function PlannerProvider({ children }: PropsWithChildren) {
  const [client] = useState(() => {
    try {
      return new RemoteClient(APP_API_BASE)
    } catch {
      return null
    }
  })
  const [session, setSession] = useState<Session | null>(null)
  const [error, setError] = useState(''),
    [pending, setPending] = useState<Record<string, boolean>>({})
  const [mealId, setMealId] = useState(''),
    [draft, setDraftState] = useState<RecognitionDraft | null>(null)
  const [shareInvite, setShareInvite] = useState('')
  const visible = useRef(true),
    alive = useRef(true),
    counts = useRef(new Map<string, number>())
  const scope = session ? session.actorId + ':' + session.activeSpaceId : ''
  const scopeRef = useRef(scope)
  scopeRef.current = scope
  const sessionRef = useRef(session)
  sessionRef.current = session
  const lastFull = useRef(0)
  const polling = useRef(false)
  async function reload() {
    if (!client) {
      setError('餐桌暂时无法打开，请稍后重试')
      return
    }
    try {
      const value = await client.read()
      if (alive.current) {
        setSession(value)
        setError('')
        lastFull.current = Date.now()
      }
    } catch (e) {
      if (alive.current) setError((e as Error).message)
    }
  }
  /** 轮询先查版本；只有共享数据变化时才重新拉取整份空间。 */
  async function poll() {
    if (polling.current) return
    const current = sessionRef.current
    if (!client || !current) {
      await reload()
      return
    }
    const space = current.spaces.find((s) => s.id === current.activeSpaceId)
    if (!space || Date.now() - lastFull.current > 5 * 60000) {
      await reload()
      return
    }
    try {
      polling.current = true
      const latest = await client.revision(space.id)
      if (latest.revision !== space.revision) await reload()
    } catch {
      /* 旧服务或网络抖动：至少每分钟回退到一次完整同步 */
      if (Date.now() - lastFull.current > 60000) await reload()
    } finally {
      polling.current = false
    }
  }
  useEffect(() => {
    alive.current = true
    void reload()
    void cleanupSavedPhotos()
    const timer = setInterval(() => {
      if (visible.current) void poll()
    }, 12000)
    return () => {
      alive.current = false
      clearInterval(timer)
    }
  }, [client])
  useDidShow(() => {
    visible.current = true
    void poll()
  })
  useDidHide(() => {
    visible.current = false
  })
  useEffect(() => {
    if (!scope) return
    setMealId(String(Taro.getStorageSync('meal-target:' + scope) || ''))
    setDraftState(Taro.getStorageSync('recipe-draft:' + scope) || null)
    setShareInvite('')
  }, [scope])
  function setMealTarget(id: string) {
    setMealId(id)
    if (scope) Taro.setStorageSync('meal-target:' + scope, id)
  }
  function setDraft(value: RecognitionDraft | null) {
    setDraftState(value)
    if (scope)
      value
        ? Taro.setStorageSync('recipe-draft:' + scope, value)
        : Taro.removeStorageSync('recipe-draft:' + scope)
  }
  function goTab(next: Screen) {
    void Taro.switchTab({ url: ROUTES[next] }).catch(() => {})
  }
  function go(next: Screen, id?: string, params: Record<string, string> = {}) {
    if (TAB_SCREENS.includes(next)) {
      goTab(next)
      return
    }
    const target =
      params.newMeal === 'yes'
        ? ''
        : Object.prototype.hasOwnProperty.call(params, 'mealId')
          ? params.mealId
          : ['meal', 'complete', 'cooking', 'wheel'].includes(next)
            ? id
            : mealId
    if (target) setMealTarget(target)
    const url = routeUrl(next, id, { ...(target ? { mealId: target } : {}), ...params })
    const pages = Taro.getCurrentPages()
    void (pages.length >= 9 ? Taro.redirectTo({ url }) : Taro.navigateTo({ url })).catch(() =>
      notify('页面暂时无法打开，请再试一次')
    )
  }
  function goBack() {
    if (Taro.getCurrentPages().length > 1) void Taro.navigateBack()
    else goTab('home')
  }
  /** 返回页面栈里最近的目标页，避免「返回」不断压栈；栈里没有时再正常跳转。 */
  function goBackTo(screen: Screen) {
    const target = ROUTES[screen].replace(/^\//, ''),
      pages = Taro.getCurrentPages()
    for (let i = pages.length - 2; i >= 0; i--) {
      const route = String((pages[i] as { route?: string }).route || '').replace(/^\//, '')
      if (route === target) {
        void Taro.navigateBack({ delta: pages.length - 1 - i }).catch(() => goTab(screen))
        return
      }
    }
    if (TAB_SCREENS.includes(screen)) goTab(screen)
    else go(screen)
  }
  async function run(action: string, data: Record<string, unknown> = {}, success?: string) {
    if (!client) throw new Error('餐桌暂不可用')
    const resource = action + ':' + String(data.mealId || data.id || 'space')
    const requestedScope = scope
    counts.current.set(resource, (counts.current.get(resource) || 0) + 1)
    setPending((old) => ({ ...old, [resource]: true }))
    try {
      const result = await client.run(action, data)
      setSession(client.snapshot())
      if (scopeRef.current !== requestedScope) throw new Error('已切换餐桌，原餐桌的操作已完成')
      if (success) void notify(success)
      return result.result
    } catch (e) {
      if ((e as { code?: string }).code === 'CONFLICT') await reload()
      void notify((e as Error).message)
      throw e
    } finally {
      const left = (counts.current.get(resource) || 1) - 1
      counts.current.set(resource, left)
      setPending((old) => ({ ...old, [resource]: left > 0 }))
    }
  }
  return (
    <PlannerBoot.Provider value={{ ready: !!client && !!session, error, reload }}>
      <Planner.Provider
        value={{
          session: session!,
          client: client!,
          screen: 'home',
          dishId: '',
          mealId,
          busy: Object.values(pending).some(Boolean),
          pending,
          go,
          goTab,
          goBack,
          goBackTo,
          setMealTarget,
          reload,
          refresh: () => setSession(client!.snapshot()),
          sync: poll,
          run,
          draft,
          setDraft,
          shareInvite,
          setShareInvite,
        }}
      >
        {children}
      </Planner.Provider>
    </PlannerBoot.Provider>
  )
}
