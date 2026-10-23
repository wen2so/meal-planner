import { DishEditorPage } from '../../features/DishEditor'
import { PageFrame } from '../../components/PageFrame'
export default function Page() {
  return (
    <PageFrame screen="edit">
      <DishEditorPage />
    </PageFrame>
  )
}
