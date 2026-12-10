import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { TeachersPage } from '@/components/teachers/teachers-page'

export const Route = createFileRoute('/_app/admin/teachers')({
  validateSearch: z.object({
    page: z.number().int().min(1).optional().catch(undefined),
    q: z.string().optional().catch(undefined),
    status: z
      .enum(['pending', 'active', 'disabled'])
      .optional()
      .catch(undefined),
  }),
  component: TeachersPage,
})
