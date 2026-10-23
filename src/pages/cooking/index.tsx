import { CookingPage } from '../../features/Cooking'
import { PageFrame } from '../../components/PageFrame'
export default function Page() {
  return (
    <PageFrame screen="cooking">
      <CookingPage />
    </PageFrame>
  )
}
