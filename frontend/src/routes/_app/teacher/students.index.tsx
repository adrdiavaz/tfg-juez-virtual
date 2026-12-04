import { createFileRoute } from '@tanstack/react-router'
import { StudentsPage } from '@/components/students/students-page'

export const Route = createFileRoute('/_app/teacher/students/')({
  component: StudentsPage,
})
