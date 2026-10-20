import { View, Text, Image, Button } from '@tarojs/components'
import food from '../../assets/salad.jpg'

export default function Index() {
  return <View className='app-shell'>
    <View className='app-header'><Text className='brand'>♧ 食刻</Text><Text className='mode-label'>本地体验</Text></View>
    <View className='page-content'>
      <Text className='eyebrow'>我们的小家</Text>
      <Text className='page-title'>今晚，吃点好的</Text>
      <Text className='muted'>把日子，吃成喜欢的样子</Text>
      <View className='hero'><Image src={food} mode='aspectFill' className='hero-image'/><View className='hero-copy'><Text className='hero-title'>把秋天端上餐桌</Text><Text>共享菜单 · 一起好好吃</Text></View></View>
      <View className='card'><Text className='section-title'>我们的共享餐桌</Text><Text className='muted'>家庭菜单、多人点菜和食材管理，即将在这里相遇。</Text></View>
      <Button className='primary'>今天一起吃什么</Button>
    </View>
  </View>
}
