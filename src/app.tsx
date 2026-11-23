import { PropsWithChildren } from 'react'
import './app.css'
import './styles/agent.css'
import { RecoveryBoundary } from './components/Recovery'
import { PlannerProvider } from './services/provider'
import { MotionProvider } from './services/motion'

export default function App({ children }: PropsWithChildren) {
  return (
    <RecoveryBoundary>
      <MotionProvider>
        <PlannerProvider>{children}</PlannerProvider>
      </MotionProvider>
    </RecoveryBoundary>
  )
}
