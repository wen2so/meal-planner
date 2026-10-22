import { useEffect, useRef, useState } from 'react'
import { Button } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { Icon } from './Icon'
import { SrOnly } from './ui'

export function useWishToggle(dishId: string) {
  const p = usePlanner(),
    s = useSpace(),
    actual = (s.wishes[p.session.actorId] || []).includes(dishId),
    [override, setOverride] = useState<boolean | null>(null),
    [pending, setPending] = useState(false),
    pendingRef = useRef(false)
  useEffect(() => {
    setOverride(null)
  }, [dishId])
  async function toggle() {
    if (pendingRef.current) return
    pendingRef.current = true
    const next = !(override ?? actual)
    setOverride(next)
    setPending(true)
    try {
      await p.run('wish.set', { id: dishId, selected: next })
    } catch {
      /* 错误由 run 统一提示 */
    } finally {
      pendingRef.current = false
      setPending(false)
      setOverride(null)
    }
  }
  return { wished: override ?? actual, pending, toggle }
}

export function WishButton({ dishId, className = '' }: { dishId: string; className?: string }) {
  const { wished, pending, toggle } = useWishToggle(dishId)
  return (
    <Button
      className={'wish-button ' + (wished ? 'on ' : '') + className}
      disabled={pending}
      onClick={() => void toggle()}
    >
      <Icon name={wished ? 'heart-filled' : 'heart'} className="wish-icon" />
      <SrOnly>{wished ? '取消想吃' : '想吃'}</SrOnly>
    </Button>
  )
}

export function wishCount(wishes: Record<string, string[]>, dishId: string) {
  return Object.values(wishes).filter((ids) => ids.includes(dishId)).length
}
