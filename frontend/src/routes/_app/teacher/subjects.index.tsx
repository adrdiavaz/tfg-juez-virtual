import { createFileRoute } from '@tanstack/react-router'
import { SubjectsPage } from '@/components/subjects/subjects-page'

export const Route = createFileRoute('/_app/teacher/subjects/')({
  component: SubjectsPage,
})
