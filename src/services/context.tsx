import { createContext, useContext } from 'react'
import type { Session } from './session'
import type { PlannerClient } from './client'
import type { Dish } from '../domain'
export interface RecognitionDraft {
  kind: '成品照片' | '菜谱截图' | '食材照片'
  photo: string
  source: 'sample' | 'ai'
  dish: Partial<Dish>
  proposal?: { taskId: string; recipeId: string }
}
export type Screen =
  | 'home'
  | 'menu'
  | 'detail'
  | 'capture'
  | 'recommend'
  | 'meal'
  | 'cooking'
  | 'wheel'
  | 'inventory'
  | 'shopping'
  | 'complete'
  | 'space'
  | 'history'
  | 'review'
  | 'edit'
  | 'settings'
export interface PlannerContext {
  session: Session
  client: PlannerClient
  screen: Screen
  dishId: string
  mealId: string
  busy: boolean
  go: (screen: Screen, id?: string, params?: Record<string, string>) => void
  goTab: (screen: Screen) => void
  refresh: () => void
  reload: () => Promise<void>
  goBack: () => void
  goBackTo: (screen: Screen) => void
  setMealTarget: (id: string) => void
  pending: Record<string, boolean>
  setShareInvite: (token: string) => void
  shareInvite: string
  run: (action: string, data?: Record<string, unknown>, success?: string) => Promise<unknown>
  draft: RecognitionDraft | null
  setDraft: (draft: RecognitionDraft | null) => void
}
export const Planner = createContext<PlannerContext | null>(null)
export function usePlanner() {
  const c = useContext(Planner)
  if (!c) throw new Error('缺少应用上下文')
  return c
}
export function useSpace() {
  const { session } = usePlanner()
  const space = session.spaces.find((s) => s.id === session.activeSpaceId)
  if (!space) throw new Error('找不到当前餐桌')
  return space
}
