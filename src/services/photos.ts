import Taro from '@tarojs/taro'
import salad from '../assets/salad.jpg'
import bowl from '../assets/bowl.jpg'
import soup from '../assets/soup.jpg'
import greens from '../assets/greens.jpg'
const photos: Record<string, string> = { salad, bowl, soup, greens }
const cloudPhotoUrls: Record<string, string> = {}
export function setCloudPhotoUrls(urls: Record<string, string>) {
  Object.assign(cloudPhotoUrls, urls)
}
export function photoUrl(photo: string) {
  return photos[photo] || cloudPhotoUrls[photo] || photo || salad
}
export async function pickPhoto(): Promise<string> {
  const r = await Taro.chooseImage({
    count: 1,
    sizeType: ['compressed'],
    sourceType: ['album', 'camera'],
  })
  const file = r.tempFiles[0]
  if (file.size > 6 * 1024 * 1024) throw new Error('请选择小于 6MB 的图片')
  if (process.env.TARO_ENV === 'weapp') {
    const saved = await Taro.saveFile({ tempFilePath: r.tempFilePaths[0] })
    if (!('savedFilePath' in saved)) throw new Error('照片保存失败')
    return saved.savedFilePath
  }
  const response = await fetch(r.tempFilePaths[0]),
    blob = await response.blob()
  const img = await createImageBitmap(blob),
    canvas = document.createElement('canvas'),
    scale = Math.min(1, 1200 / img.width, 1200 / img.height)
  canvas.width = Math.round(img.width * scale)
  canvas.height = Math.round(img.height * scale)
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  img.close()
  const data = canvas.toDataURL('image/jpeg', 0.75)
  if (data.length > 2200000) throw new Error('图片过大，请裁剪后重试')
  return data
}
