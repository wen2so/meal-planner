import HomePage from '../../features/Home'
import { PageFrame } from '../../components/PageFrame'
export default function Page() {
  return (
    <PageFrame screen="home">
      <HomePage />
    </PageFrame>
  )
}
