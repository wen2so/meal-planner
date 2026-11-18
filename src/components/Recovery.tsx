import { Component, PropsWithChildren } from 'react'
import { View, Text, Button } from '@tarojs/components'
import { APP_NAME } from '../brand'

export function RecoveryPanel({ onRetry }: { error?: Error; onRetry: () => void }) {
  return (
    <View className="app-shell page-content recovery">
      <Text className="page-title">{APP_NAME}</Text>
      <Text className="section-title">页面没能打开</Text>
      <Text className="muted">看看网络通不通，再试一次。</Text>
      <Button className="primary" onClick={onRetry}>
        重新打开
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
