import { INPUT_LIMITS as L } from '../../domain/validation'
import { useState, useEffect, useRef } from 'react'
import { View, Text, Button } from '@tarojs/components'
import Taro, {
  useShareAppMessage,
  useDidShow,
  useDidHide,
  useLoad,
  usePageScroll,
  usePullDownRefresh,
} from '@tarojs/taro'
import { APP_NAME, APP_TAGLINE } from '../../brand'
import { RecoveryBoundary, RecoveryPanel } from '../../components/Recovery'
import { Icon } from '../../components/Icon'
import type { IconName } from '../../components/Icon'
import { RemoteClient } from '../../services/remote'
import type { Session } from '../../services/session'
import type { PlannerClient } from '../../services/client'
import { Planner } from '../../services/context'
import type { Screen, RecognitionDraft } from '../../services/context'
import { notify, FormSheet } from '../../components/ui'
import { formatDateTime } from '../../services/format'
import SpacePage from '../../features/Space'
import HomePage from '../../features/Home'
import { MenuPage, DetailPage } from '../../features/Dishes'
import { CapturePage, RecognitionPage } from '../../features/Capture'
import { MealPage } from '../../features/Meals'
import { CookingPage } from '../../features/Cooking'
import { RecommendPage } from '../../features/Recommend'
import { WheelPage } from '../../features/Wheel'
import { InventoryPage } from '../../features/Inventory'
import { ShoppingPage } from '../../features/Shopping'
import { CompletePage, HistoryPage } from '../../features/Complete'
import { ReviewPage } from '../../features/Review'

const titles: Record<Screen, string> = {
  home: APP_NAME,
  menu: '菜单',
  detail: '菜品详情',
  capture: '拍照录菜',
  recognition: '确认识别结果',
  recommend: '这一餐的搭配',
  meal: '一起吃',
  cooking: '开火做饭',
  wheel: '转盘选菜',
  inventory: '食材',
  shopping: '采购',
  complete: '完成这一餐',
  space: '我们的餐桌',
  history: '用餐记录',
  review: '需要确认的事',
}
const back: Partial<Record<Screen, Screen>> = {
  detail: 'menu',
  capture: 'menu',
  recognition: 'capture',
  recommend: 'home',
  cooking: 'meal',
  wheel: 'meal',
  shopping: 'inventory',
  complete: 'meal',
  space: 'home',
  history: 'home',
  review: 'home',
}
const pages = {
  home: HomePage,
  space: SpacePage,
  menu: MenuPage,
  detail: DetailPage,
  capture: CapturePage,
  recognition: RecognitionPage,
  meal: MealPage,
  cooking: CookingPage,
  recommend: RecommendPage,
  wheel: WheelPage,
  inventory: InventoryPage,
  shopping: ShoppingPage,
  complete: CompletePage,
  history: HistoryPage,
  review: ReviewPage,
}
interface NavEntry {
  screen: Screen
  dishId: string
  mealId: string
  scrollTop: number
}
function bootClient(): { client: PlannerClient; error: null } | { client: null; error: Error } {
  try {
    return { client: new RemoteClient(APP_API_BASE), error: null }
  } catch (error) {
    return { client: null, error: error as Error }
  }
}
export default function Index() {
  const [boot, setBoot] = useState(bootClient)
  return boot.error ? (
    <RecoveryPanel error={boot.error} onRetry={() => setBoot(bootClient())} />
  ) : (
    <RecoveryBoundary>
      <PlannerPage client={boot.client!} />
    </RecoveryBoundary>
  )
}
function PlannerPage({ client }: { client: PlannerClient }) {
  const [session, setSession] = useState<Session | null>(null),
    [screen, setScreen] = useState<Screen>('home'),
    [dishId, setDishId] = useState(''),
    [mealId, setMealId] = useState(''),
    [busy, setBusy] = useState(false),
    [draft, setDraft] = useState<RecognitionDraft | null>(null),
    [startupError, setStartupError] = useState(''),
    [lastUpdated, setLastUpdated] = useState(0),
    [invitation, setInvitation] = useState<{
      spaceId: string
      token: string
      spaceName: string
    } | null>(null),
    [shareSpaceId, setShareSpaceId] = useState(''),
    [navStack, setNavStack] = useState<NavEntry[]>([])
  const pendingCount = useRef(0)
  const visible = useRef(true),
    alive = useRef(true),
    scrollY = useRef(0),
    pull = useRef<() => Promise<void>>(async () => {})
  usePageScroll(({ scrollTop }) => {
    scrollY.current = scrollTop
  })
  useLoad((options) => {
    if (options.spaceId && options.invite) {
      const spaceId = String(options.spaceId),
        token = String(options.invite)
      void client
        .inviteInfo(spaceId, token)
        .then((info) => {
          if (alive.current) setInvitation({ spaceId, token, spaceName: info.spaceName })
        })
        .catch((e) => {
          if (alive.current) void notify((e as Error).message)
        })
    }
    if (options.dishId) {
      setDishId(String(options.dishId))
      setScreen('detail')
      if (options.spaceId) setShareSpaceId(String(options.spaceId))
    } else if (options.mealId) {
      setMealId(String(options.mealId))
      setScreen('meal')
      if (options.spaceId) setShareSpaceId(String(options.spaceId))
    }
  })
  useShareAppMessage(() => {
    const space = session?.spaces.find((s) => s.id === session.activeSpaceId),
      dish = screen === 'detail' ? space?.dishes.find((d) => d.id === dishId) : undefined,
      activeMeal =
        screen === 'meal'
          ? space?.meals.find(
              (m) => m.id === mealId && ['collecting', 'cooking'].includes(m.status)
            ) || space?.meals.find((m) => ['collecting', 'cooking'].includes(m.status))
          : undefined,
      invite =
        screen === 'space'
          ? space?.invites.find((i) => i.remaining > 0 && i.expiresAt > Date.now())
          : undefined
    return {
      title: dish
        ? dish.name + ' · ' + APP_NAME
        : activeMeal
          ? activeMeal.status === 'collecting'
            ? '一起来挑「' + activeMeal.name + '」的菜'
            : '今晚的菜单定了，来看看'
          : invite
            ? '邀请你加入「' + space?.name + '」的美味予你餐桌'
            : APP_TAGLINE,
      path:
        '/pages/index/index' +
        (dish
          ? '?dishId=' +
            encodeURIComponent(dish.id) +
            (space ? '&spaceId=' + encodeURIComponent(space.id) : '')
          : activeMeal
            ? '?mealId=' +
              encodeURIComponent(activeMeal.id) +
              (space ? '&spaceId=' + encodeURIComponent(space.id) : '')
            : invite
              ? '?spaceId=' +
                encodeURIComponent(space!.id) +
                '&invite=' +
                encodeURIComponent(invite.token)
              : ''),
    }
  })
  useEffect(() => {
    alive.current = true
    pull.current = async () => {
      try {
        const value = await client.read()
        if (!alive.current) return
        setSession(value)
        setStartupError('')
        setLastUpdated(Date.now())
      } catch (e) {
        if (alive.current) setStartupError((e as Error).message)
      }
    }
    void pull.current()
    const timer = setInterval(() => {
      if (visible.current) void pull.current()
    }, 12000)
    return () => {
      alive.current = false
      clearInterval(timer)
    }
  }, [client])
  usePullDownRefresh(async () => {
    await pull.current()
    await Taro.stopPullDownRefresh()
  })
  useEffect(() => {
    if (!session || !shareSpaceId) return
    if (session.activeSpaceId === shareSpaceId) {
      setShareSpaceId('')
      return
    }
    let cancelled = false
    try {
      void Promise.resolve(client.switchSpace(shareSpaceId))
        .then(() => {
          if (cancelled) return
          setSession(client.snapshot())
          setShareSpaceId('')
        })
        .catch((e) => {
          if (!cancelled) {
            setShareSpaceId('')
            void notify((e as Error).message)
          }
        })
    } catch {
      setShareSpaceId('')
    }
    return () => {
      cancelled = true
    }
  }, [client, session, shareSpaceId])
  useEffect(() => {
    if (!session || !invitation) return
    const invited = session.spaces.find((s) => s.id === invitation.spaceId)
    if (invited?.members.some((m) => m.id === session.actorId)) {
      setInvitation(null)
      void notify('你已在这张餐桌里')
    }
  }, [session, invitation])
  useDidShow(() => {
    visible.current = true
    void pull.current()
  })
  useDidHide(() => {
    visible.current = false
  })
  function refresh() {
    setSession(client.snapshot())
  }
  function scrollTo(top: number) {
    Taro.nextTick(() => void Taro.pageScrollTo({ scrollTop: top, duration: 0 }))
  }
  function go(next: Screen, id?: string) {
    setNavStack((stack) => [...stack, { screen, dishId, mealId, scrollTop: scrollY.current }])
    if (id) {
      if (next === 'detail') setDishId(id)
      else setMealId(id)
    } else if (next === 'meal' || next === 'shopping' || next === 'complete') {
      setMealId('')
    }
    setScreen(next)
    scrollTo(0)
  }
  function goTab(next: Screen) {
    setNavStack([])
    setDishId('')
    setMealId('')
    setScreen(next)
    scrollTo(0)
  }
  function goBack() {
    const last = navStack[navStack.length - 1]
    if (!last) {
      setScreen(back[screen] || 'home')
      scrollTo(0)
      return
    }
    setNavStack(navStack.slice(0, -1))
    setScreen(last.screen)
    setDishId(last.dishId)
    setMealId(last.mealId)
    scrollTo(last.scrollTop)
  }
  async function run(action: string, data: Record<string, unknown> = {}, success?: string) {
    pendingCount.current++
    setBusy(true)
    try {
      const out = await client.run(action, data)
      refresh()
      if (success) void notify(success)
      return out.result
    } catch (e) {
      void notify((e as Error).message)
      throw e
    } finally {
      pendingCount.current--
      setBusy(pendingCount.current > 0)
    }
  }
  if (!session)
    return (
      <View className="app-shell page-content startup">
        <Text className="page-title">{APP_NAME}</Text>
        <Text className="muted">{startupError || '正在连接你的共享餐桌…'}</Text>
        {startupError && (
          <Button className="primary" onClick={() => void pull.current()}>
            重新连接
          </Button>
        )}
      </View>
    )
  const tab = ['home', 'menu', 'meal', 'inventory'].includes(screen),
    Page = pages[screen]
  const top = Taro.getMenuButtonBoundingClientRect().top || 14
  return (
    <Planner.Provider
      value={{
        session,
        client,
        screen,
        dishId,
        mealId,
        busy,
        go,
        goTab,
        refresh,
        run,
        draft,
        setDraft,
      }}
    >
      <View className="app-shell">
        <View
          className="app-header"
          style={{
            paddingTop: top,
            paddingRight: 110,
          }}
        >
          {!tab && screen !== 'home' ? (
            <Button className="brand" onClick={goBack}>
              <Icon name="chevron-left" />
              <Text className="brand-text">{titles[screen]}</Text>
            </Button>
          ) : (
            <View className="brand">
              {screen === 'home' && <Icon name="leaf" />}
              <Text className="brand-text">{titles[screen]}</Text>
            </View>
          )}
        </View>
        {busy && <View className="busy-line" />}
        {startupError && (
          <View className="sync-banner row between">
            <Text className="sync-copy">
              网络暂时不可用，正在显示上次内容
              {lastUpdated ? `（更新于 ${formatDateTime(lastUpdated)}）` : ''}。
            </Text>
            <Button className="link-button" onClick={() => void pull.current()}>
              重试
            </Button>
          </View>
        )}
        <Page key={session.activeSpaceId + ':' + screen + ':' + dishId + ':' + mealId} />
        {invitation && (
          <FormSheet
            title="加入餐桌"
            description={`确认昵称后加入「${invitation.spaceName}」。`}
            fields={[{ key: 'name', label: '加入后的昵称', maxLength: L.nickname, required: true }]}
            submit="确认加入"
            onClose={() => setInvitation(null)}
            onSubmit={async (v) => {
              await client.join(invitation.spaceId, invitation.token, v.name)
              refresh()
              setInvitation(null)
              if (screen !== 'detail' && screen !== 'meal') go('space')
            }}
          />
        )}
        {tab && (
          <View className="bottom-nav">
            <View className="bottom-nav-items">
              {[
                ['home', 'home', '今天'],
                ['menu', 'book', '菜单'],
                ['meal', 'people', '一起吃'],
                ['inventory', 'fridge', '食材'],
              ].map(([id, ico, label]) => (
                <Button
                  key={id}
                  className={'tab-button ' + (screen === id ? 'active' : '')}
                  onClick={() => goTab(id as Screen)}
                >
                  <View className="tab-icon">
                    <Icon name={ico as IconName} />
                  </View>
                  <Text>{label}</Text>
                </Button>
              ))}
            </View>
          </View>
        )}
      </View>
    </Planner.Provider>
  )
}
