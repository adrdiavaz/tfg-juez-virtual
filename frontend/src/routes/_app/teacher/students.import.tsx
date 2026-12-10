import { createFileRoute } from '@tanstack/react-router'
import { ImportStudentsView } from '@/views/students/import-students-view'

export const Route = createFileRoute('/_app/teacher/students/import')({
  component: ImportStudentsView,
})
