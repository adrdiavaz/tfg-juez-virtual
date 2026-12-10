import { createFileRoute } from '@tanstack/react-router'
import { subjectSearchSchema } from '@/types/subjects'
import { SubjectView } from '@/views/subjects/subject-view'

export const Route = createFileRoute('/_app/teacher/subjects/$subjectId')({
  validateSearch: subjectSearchSchema,
  component: SubjectView,
})
