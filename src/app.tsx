import { PropsWithChildren } from 'react'
import './app.css'
import { RecoveryBoundary } from './components/Recovery'
import { PlannerProvider } from './services/provider'

export default function App({ children }: PropsWithChildren) {
  return (
    <RecoveryBoundary>
      <PlannerProvider>{children}</PlannerProvider>
    </RecoveryBoundary>
  )
}
