import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { SubjectPage } from '@/components/subjects/subject-page'

export const Route = createFileRoute('/_app/teacher/subjects/$subjectId')({
  validateSearch: z.object({
    group: z.number().int().optional().catch(undefined),
  }),
  component: SubjectRoute,
})

function SubjectRoute() {
  const { subjectId } = Route.useParams()
  const { group } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <SubjectPage
      subjectId={Number(subjectId)}
      groupId={group}
      onSelectGroup={(id) => navigate({ search: { group: id }, replace: true })}
    />
  )
}
