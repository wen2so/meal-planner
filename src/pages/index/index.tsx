import { useState, useEffect } from 'react'
import { View, Text, Button } from '@tarojs/components'
import Taro, { useShareAppMessage } from '@tarojs/taro'
import { APP_NAME, APP_TAGLINE } from '../../brand'
import { LocalClient } from '../../services/local'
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

const titles: Record<Screen,string> = { home:APP_NAME,menu:'共享菜单',detail:'菜品详情',capture:'拍照录菜',recognition:'确认识别结果',recommend:'今晚的搭配',meal:'一起吃',wheel:'转盘选菜',inventory:'我的小冰箱',shopping:'采购清单',complete:'完成这一餐',space:'共享空间',history:'用餐记录' }
const back:Partial<Record<Screen,Screen>>={detail:'menu',capture:'menu',recognition:'capture',recommend:'home',wheel:'meal',shopping:'inventory',complete:'meal',space:'home',history:'home'}
const pages={home:HomePage,space:SpacePage,menu:MenuPage,detail:DetailPage,capture:CapturePage,recognition:RecognitionPage,meal:MealPage,recommend:RecommendPage,wheel:WheelPage,inventory:InventoryPage,shopping:ShoppingPage,complete:CompletePage,history:HistoryPage}
export default function Index() {
  const [client] = useState(() => new LocalClient({ get:k=>Taro.getStorageSync(k),set:(k,v)=>Taro.setStorageSync(k,v) }))
  const [session,setSession] = useState(() => client.snapshot()), [screen,setScreen] = useState<Screen>('home'), [dishId,setDishId] = useState(''), [mealId,setMealId] = useState(''), [busy,setBusy] = useState(false), [draft,setDraft]=useState<RecognitionDraft|null>(null)
  useShareAppMessage(()=>({title:APP_TAGLINE,path:'/pages/index/index'}))
  function refresh() { setSession(client.snapshot()) }
  function go(next: Screen,id?:string) { if(id){if(next==='detail')setDishId(id);else setMealId(id)}setScreen(next); void Taro.pageScrollTo({scrollTop:0,duration:0}) }
  async function run(action:string,data:Record<string,unknown>={}) { setBusy(true);try{const out=client.run(action,data);refresh();return out.result}catch(e){void notify((e as Error).message);throw e}finally{setBusy(false)} }
  useEffect(() => { const refreshFromStorage=()=>refresh(); if(process.env.TARO_ENV==='h5'){window.addEventListener('storage',refreshFromStorage);return()=>window.removeEventListener('storage',refreshFromStorage)} },[])
  const tab=['home','menu','meal','inventory'].includes(screen),Page=pages[screen]
  const top = process.env.TARO_ENV==='weapp' ? (Taro.getWindowInfo?.().statusBarHeight || 24) : 0
  return <Planner.Provider value={{session,client,screen,dishId,mealId,busy,go,refresh,run,draft,setDraft}}><View className='app-shell'>
    <View className='app-header' style={{paddingTop:top+14}}><Button className='brand' onClick={()=>go(screen==='home'?'space':back[screen]||'home')}>{screen==='home'?'♧':'‹'} {titles[screen]}</Button><Text className='mode-label'>本地体验 · 自动保存</Text></View>
    <Page/>
    {tab && <View className='bottom-nav'>{[['home','⌂','今天'],['menu','▤','菜单'],['meal','♧','一起吃'],['inventory','▣','食材']].map(([id,ico,label])=><Button key={id} className={'tab-button '+(screen===id?'active':'')} onClick={()=>go(id as Screen)}><Text className='tab-icon'>{ico}</Text><Text>{label}</Text></Button>)}</View>}
  </View></Planner.Provider>
}
