import { useState } from 'react'
import { View, Textarea } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { IconButton, notify } from '../../components/ui'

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
  text,
  onChange,
  onSend,
  onPhoto,
}: {
  busy: boolean
  text: string
  onChange: (text: string) => void
  onSend: () => void
  onPhoto: (photo: string, kind: 'stock' | 'recipe') => Promise<boolean>
}) {
  const [picking, setPicking] = useState(false)
  function submit() {
    if (text.trim() && !busy) onSend()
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
    <View className="composer">
      <View className="composer-shell">
        <Textarea
          className="composer-input"
          value={text}
          maxlength={2000}
          autoHeight
          cursorSpacing={24}
          adjustPosition
          placeholder="说说这顿想怎么吃…"
          placeholderClass="input-placeholder"
          confirmType="send"
          showConfirmBar={false}
          onInput={(e) => onChange(e.detail.value)}
          onConfirm={submit}
        />
        <View className="composer-actions">
          <IconButton
            icon="camera"
            label="拍照或选图片"
            className="composer-attach"
            disabled={busy || picking}
            onClick={() => void pick()}
          />
          <IconButton
            icon="arrow"
            label="发送"
            variant="primary"
            className="composer-send"
            disabled={busy || !text.trim()}
            onClick={submit}
          />
        </View>
      </View>
    </View>
  )
}
