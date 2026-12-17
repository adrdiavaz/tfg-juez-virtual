import { createFileRoute } from '@tanstack/react-router'
import { activitiesSearchSchema } from '@/types/activities'
import { ActivitiesView } from '@/views/activities/activities-view'

export const Route = createFileRoute('/_app/teacher/activities/')({
  validateSearch: activitiesSearchSchema,
  component: ActivitiesView,
})
