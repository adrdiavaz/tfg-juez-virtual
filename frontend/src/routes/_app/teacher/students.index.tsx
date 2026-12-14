import { createFileRoute } from '@tanstack/react-router'
import { studentsSearchSchema } from '@/types/students'
import { StudentsView } from '@/views/students/students-view'

export const Route = createFileRoute('/_app/teacher/students/')({
  validateSearch: studentsSearchSchema,
  component: StudentsView,
})
