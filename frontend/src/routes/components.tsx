import { createFileRoute } from '@tanstack/react-router'
import { ComponentsView } from '@/views/dev/components-view'

export const Route = createFileRoute('/components')({
  component: ComponentsView,
})
