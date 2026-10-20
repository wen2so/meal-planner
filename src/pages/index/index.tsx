import { useState, useEffect } from 'react'
import { View, Text, Image, Button } from '@tarojs/components'
import Taro from '@tarojs/taro'
import food from '../../assets/salad.jpg'
import { LocalClient } from '../../services/local'
import { Planner } from '../../services/context'
import type { Screen, RecognitionDraft } from '../../services/context'
import { notify } from '../../components/ui'
import SpacePage from '../../features/Space'
import { MealPage } from '../../features/Meals'
import { RecommendPage } from '../../features/Recommend'
import { WheelPage } from '../../features/Wheel'
import { InventoryPage } from '../../features/Inventory'
import { ShoppingPage } from '../../features/Shopping'
import { MenuPage, DetailPage } from '../../features/Dishes'
import { CapturePage, RecognitionPage } from '../../features/Capture'

const titles: Record<Screen,string> = { home:'食刻',menu:'共享菜单',detail:'菜品详情',capture:'拍照录菜',recognition:'确认识别结果',recommend:'今晚的搭配',meal:'一起吃',wheel:'转盘选菜',inventory:'我的小冰箱',shopping:'采购清单',complete:'完成这一餐',space:'共享空间',history:'用餐记录' }
export default function Index() {
  const [client] = useState(() => new LocalClient({ get:k=>Taro.getStorageSync(k),set:(k,v)=>Taro.setStorageSync(k,v) }))
  const [session,setSession] = useState(() => client.snapshot()), [screen,setScreen] = useState<Screen>('home'), [dishId,setDishId] = useState(''), [mealId,setMealId] = useState(''), [busy,setBusy] = useState(false)
  const [draft,setDraft]=useState<RecognitionDraft|null>(null)
  function refresh() { setSession(client.snapshot()) }
  function go(next: Screen,id?:string) { if(id){if(next==='detail')setDishId(id);else setMealId(id)}setScreen(next); void Taro.pageScrollTo({scrollTop:0,duration:0}) }
  async function run(action:string,data:Record<string,unknown>={}) { setBusy(true);try{const out=client.run(action,data);refresh();return out.result}catch(e){void notify((e as Error).message);throw e}finally{setBusy(false)} }
  useEffect(() => { const refreshFromStorage=()=>refresh(); if(process.env.TARO_ENV==='h5'){window.addEventListener('storage',refreshFromStorage);return()=>window.removeEventListener('storage',refreshFromStorage)} },[])
  const space=session.spaces.find(s=>s.id===session.activeSpaceId)!, tab=['home','menu','meal','inventory'].includes(screen)
  const top = process.env.TARO_ENV==='weapp' ? (Taro.getWindowInfo?.().statusBarHeight || 24) : 0
  return <Planner.Provider value={{session,client,screen,dishId,mealId,busy,go,refresh,run,draft,setDraft}}><View className='app-shell'>
    <View className='app-header' style={{paddingTop:top+14}}><Button className='brand' onClick={()=>go(screen==='home'?'space':'home')}>{screen==='home'?'♧':'‹'} {titles[screen]}</Button><Text className='mode-label'>本地体验 · 自动保存</Text></View>
    {screen==='shopping'?<ShoppingPage/>:screen==='inventory'?<InventoryPage/>:screen==='wheel'?<WheelPage/>:screen==='recommend'?<RecommendPage/>:screen==='meal'?<MealPage/>:screen==='capture'?<CapturePage/>:screen==='recognition'?<RecognitionPage/>:screen==='menu'?<MenuPage/>:screen==='detail'?<DetailPage/>:screen==='space'?<SpacePage/>:<View className='page-content'><Button className='eyebrow' onClick={()=>go('space')}>{space.name}⌄</Button><Text className='page-title'>今晚，吃点好的</Text><Text className='muted'>把日子，吃成喜欢的样子</Text><View className='hero'><Image src={food} mode='aspectFill' className='hero-image'/><View className='hero-copy'><Text className='hero-title'>把秋天端上餐桌</Text><Text>共享菜单 · 一起好好吃</Text></View></View><View className='card pale'><Text className='section-title'>{space.name}</Text><Text className='muted'>{space.members.length} 位家人一起打理</Text><Button className='link-button' onClick={()=>go('space')}>管理成员与饮食偏好 ›</Button></View></View>}
    {tab && <View className='bottom-nav'>{[['home','⌂','今天'],['menu','▤','菜单'],['meal','♧','一起吃'],['inventory','▣','食材']].map(([id,ico,label])=><Button key={id} className={'tab-button '+(screen===id?'active':'')} onClick={()=>go(id as Screen)}><Text className='tab-icon'>{ico}</Text><Text>{label}</Text></Button>)}</View>}
  </View></Planner.Provider>
}
