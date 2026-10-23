import { InventoryPage } from '../../features/Inventory'
import { PageFrame } from '../../components/PageFrame'
export default function Page() {
  return (
    <PageFrame screen="inventory">
      <InventoryPage />
    </PageFrame>
  )
}
