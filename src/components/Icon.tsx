import { Image } from '@tarojs/components'
import leaf from '../assets/icons/leaf.png'
import home from '../assets/icons/home.png'
import book from '../assets/icons/book.png'
import people from '../assets/icons/people.png'
import fridge from '../assets/icons/fridge.png'
import camera from '../assets/icons/camera.png'
import wheel from '../assets/icons/wheel.png'
import arrow from '../assets/icons/arrow.png'
const icons = { leaf, home, book, people, fridge, camera, wheel, arrow }
export type IconName = keyof typeof icons
export function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  return <Image className={'ui-icon ' + className} mode="aspectFit" src={icons[name]} />
}
