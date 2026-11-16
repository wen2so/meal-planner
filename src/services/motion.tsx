import { createContext, PropsWithChildren, useContext, useState } from 'react'
import Taro from '@tarojs/taro'

export type MotionMode = 'lively' | 'gentle' | 'reduced'
const storageKey = 'meiwei-motion-mode'
const MotionContext = createContext<{ mode: MotionMode; setMode: (mode: MotionMode) => void }>({
  mode: 'lively',
  setMode: () => {},
})

export function MotionProvider({ children }: PropsWithChildren) {
  const [mode, updateMode] = useState<MotionMode>(() => {
    try {
      const value = Taro.getStorageSync(storageKey)
      return value === 'gentle' || value === 'reduced' ? value : 'lively'
    } catch {
      return 'lively'
    }
  })
  function setMode(next: MotionMode) {
    updateMode(next)
    try {
      Taro.setStorageSync(storageKey, next)
    } catch {
      /* 保留本次选择 */
    }
  }
  return <MotionContext.Provider value={{ mode, setMode }}>{children}</MotionContext.Provider>
}

export function useMotion() {
  return useContext(MotionContext)
}
