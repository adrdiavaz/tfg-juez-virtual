import { createFileRoute } from '@tanstack/react-router'
import { CreateActivityView } from '@/views/activities/create-activity-view'

export const Route = createFileRoute('/_app/teacher/activities/new')({
  component: CreateActivityView,
})
