import { createFileRoute } from '@tanstack/react-router'
import { ImportStudentsPage } from '@/components/students/import-students-page'

export const Route = createFileRoute('/_app/teacher/students/import')({
  component: ImportStudentsPage,
})
