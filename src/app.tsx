import { PropsWithChildren } from 'react'
import './app.css'
import { RecoveryBoundary } from './components/Recovery'

export default function App({ children }: PropsWithChildren) {
  return <RecoveryBoundary>{children}</RecoveryBoundary>
}
