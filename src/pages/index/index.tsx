import { useState } from 'react'
import { View, Text, Button } from '@tarojs/components'
import Taro, { useShareAppMessage } from '@tarojs/taro'
import { APP_NAME, APP_TAGLINE } from '../../brand'
import { RecoveryBoundary, RecoveryPanel } from '../../components/Recovery'
import { Icon } from '../../components/Icon'
import type { IconName } from '../../components/Icon'
import { LocalClient, STORAGE_KEY } from '../../services/local'
import type { Session } from '../../services/local'
import { Planner } from '../../services/context'
import type { Screen, RecognitionDraft } from '../../services/context'
import { notify } from '../../components/ui'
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
function bootClient(): { client: LocalClient; error: null } | { client: null; error: Error } {
  try {
    return {
      client: new LocalClient({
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
      }),
      error: null,
    }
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
function PlannerPage({ client }: { client: LocalClient }) {
  const [session, setSession] = useState<Session>(() => client.snapshot()),
    [screen, setScreen] = useState<Screen>('home'),
    [dishId, setDishId] = useState(''),
    [mealId, setMealId] = useState(''),
    [busy, setBusy] = useState(false),
    [draft, setDraft] = useState<RecognitionDraft | null>(null)
  useShareAppMessage(() => ({ title: APP_TAGLINE, path: '/pages/index/index' }))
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
            {screen === 'home' ? <Icon name="leaf" /> : '‹'} {titles[screen]}
          </Button>
          <Text className="mode-label">本地体验 · 自动保存</Text>
        </View>
        <Page />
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
