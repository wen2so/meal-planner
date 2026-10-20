import { Component, PropsWithChildren } from 'react'
import { View, Text, Button } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { STORAGE_KEY } from '../services/local'
import { APP_NAME } from '../brand'

export function RecoveryPanel({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <View className="app-shell page-content recovery">
      <Text className="page-title">{APP_NAME}</Text>
      <Text className="section-title">暂时无法打开这份数据</Text>
      <Text className="muted">{error.message}</Text>
      <Text className="local-note">
        原数据不会自动清空。你可以先复制原始备份，再选择重新打开或重置本地体验。
      </Text>
      <Button
        className="primary"
        onClick={() => {
          const raw =
            process.env.TARO_ENV === 'h5'
              ? localStorage.getItem(STORAGE_KEY) || localStorage.getItem('shike.session.v1')
              : JSON.stringify(
                  Taro.getStorageSync(STORAGE_KEY) || Taro.getStorageSync('shike.session.v1')
                )
          void Taro.setClipboardData({ data: raw || '没有找到本地数据' })
        }}
      >
        复制原始本地数据备份
      </Button>
      <Button className="link-button" onClick={onRetry}>
        重新打开
      </Button>
      <Button
        className="link-button"
        onClick={async () => {
          if (
            (
              await Taro.showModal({
                title: '重置本地体验',
                content:
                  '此操作会删除当前设备的本地菜单、餐次和库存。请先复制备份；不会删除云端空间。',
                confirmText: '确认重置',
                confirmColor: '#b27045',
              })
            ).confirm
          ) {
            Taro.removeStorageSync(STORAGE_KEY)
            Taro.removeStorageSync('shike.session.v1')
            onRetry()
          }
        }}
      >
        已备份，重置本地体验
      </Button>
    </View>
  )
}
export class RecoveryBoundary extends Component<PropsWithChildren, { error: Error | null }> {
  state: { error: Error | null } = { error: null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  render() {
    return this.state.error ? (
      <RecoveryPanel error={this.state.error} onRetry={() => this.setState({ error: null })} />
    ) : (
      this.props.children
    )
  }
}
