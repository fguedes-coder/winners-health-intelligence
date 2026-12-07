import { DashboardShell } from '@/components/dashboard-shell'
import { LayoutReviewGallery } from './layout-review-gallery'

export const metadata = {
  title: 'Revisão de Layout | Winners Health Intelligence',
  description:
    'Galeria executiva para revisão visual dos módulos principais da plataforma.',
}

export default function LayoutReviewPage() {
  return (
    <DashboardShell title="Revisão de Layout">
      <LayoutReviewGallery />
    </DashboardShell>
  )
}
