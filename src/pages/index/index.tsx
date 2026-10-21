import { useState, useEffect, useRef } from 'react'
import { View, Text, Button } from '@tarojs/components'
import Taro, { useShareAppMessage, useDidShow, useDidHide, useLoad } from '@tarojs/taro'
import { APP_NAME, APP_TAGLINE } from '../../brand'
import { RecoveryBoundary, RecoveryPanel } from '../../components/Recovery'
import { Icon } from '../../components/Icon'
import type { IconName } from '../../components/Icon'
import { LocalClient, STORAGE_KEY } from '../../services/local'
import type { Session } from '../../services/local'
import type { PlannerClient } from '../../services/client'
import { RemoteClient } from '../../services/remote'
import { Planner } from '../../services/context'
import type { Screen, RecognitionDraft } from '../../services/context'
import { notify, FormSheet } from '../../components/ui'
import SpacePage from '../../features/Space'
import HomePage from '../../features/Home'
import { MenuPage, DetailPage } from '../../features/Dishes'
import { CapturePage, RecognitionPage } from '../../features/Capture'
import { MealPage } from '../../features/Meals'
import { RecommendPage } from '../../features/Recommend'
import { WheelPage } from '../../features/Wheel'
import { InventoryPage } from '../../features/Inventory'
import { ShoppingPage } from '../../features/Shopping'
import { CompletePage, HistoryPage } from '../../features/Complete'

const titles: Record<Screen, string> = {
  home: APP_NAME,
  menu: '共享菜单',
  detail: '菜品详情',
  capture: '拍照录菜',
  recognition: '确认识别结果',
  recommend: '今晚的搭配',
  meal: '一起吃',
  wheel: '转盘选菜',
  inventory: '我的小冰箱',
  shopping: '采购清单',
  complete: '完成这一餐',
  space: '共享空间',
  history: '用餐记录',
}
const back: Partial<Record<Screen, Screen>> = {
  detail: 'menu',
  capture: 'menu',
  recognition: 'capture',
  recommend: 'home',
  wheel: 'meal',
  shopping: 'inventory',
  complete: 'meal',
  space: 'home',
  history: 'home',
}
const pages = {
  home: HomePage,
  space: SpacePage,
  menu: MenuPage,
  detail: DetailPage,
  capture: CapturePage,
  recognition: RecognitionPage,
  meal: MealPage,
  recommend: RecommendPage,
  wheel: WheelPage,
  inventory: InventoryPage,
  shopping: ShoppingPage,
  complete: CompletePage,
  history: HistoryPage,
}
function localClient() {
  return new LocalClient({
    get: (k) => {
      const value = Taro.getStorageSync(k)
      if (
        (k === STORAGE_KEY || k === 'shike.session.v1') &&
        !value &&
        Taro.getStorageInfoSync().keys.includes(k)
      )
        throw new Error('本地数据无法读取，原数据已保留，请先备份')
      return value
    },
    set: (k, v) => Taro.setStorageSync(k, v),
  })
}
function bootClient(): { client: PlannerClient; error: null } | { client: null; error: Error } {
  try {
    const remote = APP_API_BASE && process.env.TARO_ENV === 'weapp'
    return { client: remote ? new RemoteClient(APP_API_BASE) : localClient(), error: null }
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
  const [session, setSession] = useState<Session | null>(() =>
      client.mode === 'local' ? client.snapshot() : null
    ),
    [screen, setScreen] = useState<Screen>('home'),
    [dishId, setDishId] = useState(''),
    [mealId, setMealId] = useState(''),
    [busy, setBusy] = useState(false),
    [draft, setDraft] = useState<RecognitionDraft | null>(null),
    [startupError, setStartupError] = useState(''),
    [invitation, setInvitation] = useState<{ spaceId: string; token: string } | null>(null),
    [shareSpaceId, setShareSpaceId] = useState('')
  const visible = useRef(true),
    alive = useRef(true),
    pull = useRef<() => void>(() => {})
  useLoad((options) => {
    if (options.spaceId && options.invite)
      setInvitation({ spaceId: String(options.spaceId), token: String(options.invite) })
    if (options.dishId) {
      setDishId(String(options.dishId))
      setScreen('detail')
      if (options.spaceId) setShareSpaceId(String(options.spaceId))
    }
  })
  useShareAppMessage(() => {
    const space = session?.spaces.find((s) => s.id === session.activeSpaceId),
      dish = screen === 'detail' ? space?.dishes.find((d) => d.id === dishId) : undefined,
      invite =
        screen === 'space'
          ? space?.invites.find((i) => i.remaining > 0 && i.expiresAt > Date.now())
          : undefined
    return {
      title: dish
        ? dish.name + ' · ' + APP_NAME
        : invite
          ? '邀请你加入「' + space?.name + '」的美味予你餐桌'
          : APP_TAGLINE,
      path:
        '/pages/index/index' +
        (dish
          ? '?dishId=' +
            encodeURIComponent(dish.id) +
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
    pull.current = () => {
      void client
        .read()
        .then((value) => {
          if (!alive.current) return
          setSession(value)
          setStartupError('')
        })
        .catch((e) => {
          if (alive.current) setStartupError((e as Error).message)
        })
    }
    pull.current()
    const timer = setInterval(() => {
      if (client.mode === 'remote' && visible.current) pull.current()
    }, 12000)
    return () => {
      alive.current = false
      clearInterval(timer)
    }
  }, [client])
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
        .catch(() => {
          if (!cancelled) setShareSpaceId('')
        })
    } catch {
      setShareSpaceId('')
    }
    return () => {
      cancelled = true
    }
  }, [client, session, shareSpaceId])
  useDidShow(() => {
    visible.current = true
    if (client.mode === 'remote') pull.current()
  })
  useDidHide(() => {
    visible.current = false
  })
  function refresh() {
    setSession(client.snapshot())
  }
  function go(next: Screen, id?: string) {
    if (id) {
      if (next === 'detail') setDishId(id)
      else setMealId(id)
    }
    setScreen(next)
    void Taro.pageScrollTo({ scrollTop: 0, duration: 0 })
  }
  async function run(action: string, data: Record<string, unknown> = {}) {
    setBusy(true)
    try {
      const out = await client.run(action, data)
      refresh()
      return out.result
    } catch (e) {
      void notify((e as Error).message)
      throw e
    } finally {
      setBusy(false)
    }
  }
  if (!session)
    return (
      <View className="app-shell page-content startup">
        <Text className="page-title">{APP_NAME}</Text>
        <Text className="muted">{startupError || '正在连接你的共享餐桌…'}</Text>
        {startupError && (
          <Button className="primary" onClick={() => pull.current()}>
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
      value={{ session, client, screen, dishId, mealId, busy, go, refresh, run, draft, setDraft }}
    >
      <View className="app-shell">
        <View
          className="app-header"
          style={{
            paddingTop: top,
            paddingRight: 110,
          }}
        >
          <Button
            className="brand"
            onClick={() => go(screen === 'home' ? 'space' : back[screen] || 'home')}
          >
            {screen === 'home' ? <Icon name="leaf" /> : <Icon name="chevron-left" />}
            <Text className="brand-text">{titles[screen]}</Text>
          </Button>
          <Text className="mode-label">
            {client.mode === 'local'
              ? '本地体验 · 自动保存'
              : startupError
                ? '服务连接暂不可用'
                : '自建服务 · 共享同步'}
          </Text>
        </View>
        {client.mode === 'remote' && startupError && (
          <View className="sync-banner">正在显示上次同步的数据，连接恢复后将自动刷新。</View>
        )}
        <Page />
        {invitation && (
          <FormSheet
            title="加入共享餐桌"
            description={
              client.mode === 'local'
                ? '本地体验仅支持当前设备已有的空间；跨设备邀请需要配置自建服务地址。'
                : '确认昵称后加入邀请中的共享空间。'
            }
            fields={[{ key: 'name', label: '加入后的昵称', required: true }]}
            submit="确认加入"
            onClose={() => setInvitation(null)}
            onSubmit={async (v) => {
              await client.join(invitation.spaceId, invitation.token, v.name)
              refresh()
              setInvitation(null)
              go('space')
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
                  onClick={() => go(id as Screen)}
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
