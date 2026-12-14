import { createFileRoute } from '@tanstack/react-router'
import { requireRole } from '@/services/session'

export const Route = createFileRoute('/_app/teacher')({
  beforeLoad: requireRole('teacher'),
})
