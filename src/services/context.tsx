import { createContext, useContext } from 'react'
import type { Session, LocalClient } from './local'
export type Screen = 'home'|'menu'|'detail'|'capture'|'recognition'|'recommend'|'meal'|'wheel'|'inventory'|'shopping'|'complete'|'space'|'history'
export interface PlannerContext {
  session: Session; client: LocalClient; screen: Screen; dishId: string; mealId: string; busy: boolean
  go: (screen: Screen, id?: string) => void
  refresh: () => void
  run: (action: string, data?: Record<string, unknown>) => Promise<unknown>
}
export const Planner = createContext<PlannerContext | null>(null)
export function usePlanner() { const c = useContext(Planner); if (!c) throw new Error('缺少应用上下文'); return c }
export function useSpace() { const { session } = usePlanner(); const space = session.spaces.find(s => s.id === session.activeSpaceId); if (!space) throw new Error('找不到当前共享空间'); return space }
