import { createFileRoute } from '@tanstack/react-router'
import { SubjectsView } from '@/views/subjects/subjects-view'

export const Route = createFileRoute('/_app/teacher/subjects/')({
  component: SubjectsView,
})
