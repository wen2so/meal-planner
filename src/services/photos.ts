import Taro from '@tarojs/taro'
import salad from '../assets/salad.jpg'
import bowl from '../assets/bowl.jpg'
import soup from '../assets/soup.jpg'
import greens from '../assets/greens.jpg'
const photos: Record<string, string> = { salad, bowl, soup, greens }
const remotePhotoUrls: Record<string, string> = {}
export function setRemotePhotoUrls(urls: Record<string, string>) {
  Object.assign(remotePhotoUrls, urls)
}
export function photoUrl(photo: string) {
  return photos[photo] || remotePhotoUrls[photo] || photo || salad
}
export async function pickPhoto(): Promise<string> {
  const r = await Taro.chooseImage({
    count: 1,
    sizeType: ['compressed'],
    sourceType: ['album', 'camera'],
  })
  const file = r.tempFiles[0]
  if (file.size > 6 * 1024 * 1024) throw new Error('请选择小于 6MB 的图片')
  const saved = await Taro.saveFile({ tempFilePath: r.tempFilePaths[0] })
  if (!('savedFilePath' in saved)) throw new Error('照片保存失败')
  return saved.savedFilePath
}
