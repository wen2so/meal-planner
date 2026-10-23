import { MealPage } from '../../features/Meals'
import { PageFrame } from '../../components/PageFrame'
export default function Page() {
  return (
    <PageFrame screen="meal">
      <MealPage />
    </PageFrame>
  )
}
