import { DetailPage } from '../../features/Dishes'
import { PageFrame } from '../../components/PageFrame'
export default function Page() {
  return (
    <PageFrame screen="detail">
      <DetailPage />
    </PageFrame>
  )
}
