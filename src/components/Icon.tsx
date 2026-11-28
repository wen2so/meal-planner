import { Image } from '@tarojs/components'

import { icons } from '../assets/icons'
import type { IconName } from '../assets/icons'
export type { IconName }
export function Icon({
  name,
  className = '',
  size,
}: {
  name: IconName
  className?: string
  size?: number
}) {
  return (
    <Image
      className={'ui-icon ' + className}
      mode="aspectFit"
      src={icons[name]}
      style={size ? { width: size, height: size } : undefined}
    />
  )
}
