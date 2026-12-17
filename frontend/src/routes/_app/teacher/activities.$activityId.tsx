import { createFileRoute } from '@tanstack/react-router'
import { activityStepSearchSchema } from '@/types/activities'
import { EditActivityView } from '@/views/activities/edit-activity-view'

export const Route = createFileRoute('/_app/teacher/activities/$activityId')({
  validateSearch: activityStepSearchSchema,
  component: EditActivityView,
})
