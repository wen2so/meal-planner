import { Button, Heading, Text } from './ui'
import { Component, PropsWithChildren } from 'react'
import { View } from '@tarojs/components'

import { APP_NAME } from '../brand'

export function RecoveryPanel({ onRetry }: { error?: Error; onRetry: () => void }) {
  return (
    <View className="app-shell page-content recovery">
      <Heading level={1}>{APP_NAME}</Heading>
      <Heading level={3}>页面没能打开</Heading>
      <Text tone="secondary">看看网络通不通，再试一次。</Text>
      <Button variant="primary" block onClick={onRetry}>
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
