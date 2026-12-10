import { createFileRoute } from '@tanstack/react-router'
import { teachersSearchSchema } from '@/types/teachers'
import { TeachersView } from '@/views/teachers/teachers-view'

export const Route = createFileRoute('/_app/admin/teachers')({
  validateSearch: teachersSearchSchema,
  component: TeachersView,
})
