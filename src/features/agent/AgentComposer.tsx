import { useState } from 'react'
import { View, Textarea, Button } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { Icon } from '../../components/Icon'
import { SrOnly, notify } from '../../components/ui'

export async function pickAgentPhoto(): Promise<string> {
  const result = await Taro.chooseMedia({
    count: 1,
    mediaType: ['image'],
    sizeType: ['compressed'],
    sourceType: ['album', 'camera'],
  })
  const file = result.tempFiles?.[0]
  if (!file) throw new Error('没有选到照片')
  if (Number(file.size) > 6 * 1024 * 1024) throw new Error('请选择小于 6MB 的图片')
  return file.tempFilePath
}

export function photoErrorMessage(error: unknown) {
  const value = error as { message?: string; errMsg?: string }
  return value?.message || value?.errMsg || '照片暂时打不开，再选一次'
}

export function AgentComposer({
  busy,
  onSend,
  onPhoto,
}: {
  busy: boolean
  onSend: (text: string) => Promise<boolean>
  onPhoto: (photo: string, kind: 'stock' | 'recipe') => Promise<boolean>
}) {
  const [text, setText] = useState('')
  const [picking, setPicking] = useState(false)
  async function submit() {
    const value = text.trim()
    if (!value || busy) return
    const ok = await onSend(value)
    if (ok) setText('')
  }
  async function pick() {
    if (busy || picking) return
    setPicking(true)
    try {
      const choice = await Taro.showActionSheet({ itemList: ['记食材', '整理菜谱'] }).catch(
        () => null
      )
      if (!choice) return
      const photo = await pickAgentPhoto()
      await onPhoto(photo, choice.tapIndex === 1 ? 'recipe' : 'stock')
    } catch (e) {
      const message = photoErrorMessage(e)
      if (!/cancel/i.test(message)) void notify(message)
    } finally {
      setPicking(false)
    }
  }
  return (
    <View className="agent-composer">
      <View className="agent-composer-inner">
        <Textarea
          className="agent-composer-input"
          value={text}
          maxlength={2000}
          autoHeight
          cursorSpacing={24}
          adjustPosition
          placeholder="想吃什么，或者说说家里有什么…"
          placeholderClass="input-placeholder"
          confirmType="send"
          showConfirmBar={false}
          onInput={(e) => setText(e.detail.value)}
          onConfirm={() => void submit()}
        />
        <Button
          className="agent-composer-camera"
          disabled={busy || picking}
          onClick={() => void pick()}
          aria-label="拍照或选图片"
        >
          <Icon name="camera" />
          <SrOnly>拍照或选图片</SrOnly>
        </Button>
        <Button
          className="agent-composer-send"
          disabled={busy || !text.trim()}
          onClick={() => void submit()}
          aria-label="发送"
        >
          <Icon name="arrow" />
          <SrOnly>发送</SrOnly>
        </Button>
      </View>
    </View>
  )
}
