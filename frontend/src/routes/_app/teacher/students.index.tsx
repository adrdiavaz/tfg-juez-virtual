import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { StudentsPage } from '@/components/students/students-page'

export const Route = createFileRoute('/_app/teacher/students/')({
  validateSearch: z.object({
    page: z.number().int().min(1).optional().catch(undefined),
    q: z.string().optional().catch(undefined),
    status: z
      .enum(['pending', 'active', 'disabled'])
      .optional()
      .catch(undefined),
    group: z.number().int().optional().catch(undefined),
  }),
  component: StudentsPage,
})
