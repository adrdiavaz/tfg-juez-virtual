import { createFileRoute } from '@tanstack/react-router'
import { TeacherPanelView } from '@/views/activities/teacher-panel-view'

export const Route = createFileRoute('/_app/teacher/')({
  component: TeacherPanelView,
})
