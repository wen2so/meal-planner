import { useEffect } from 'react'
import Taro from '@tarojs/taro'

/** 页面标题跟随餐次状态或录入类型变化，静态配置只作为启动占位。 */
export function usePageTitle(title: string) {
  useEffect(() => {
    if (!title) return
    void Taro.setNavigationBarTitle({ title }).catch(() => {})
  }, [title])
}
