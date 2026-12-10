import { createFileRoute } from '@tanstack/react-router'
import { requireRole } from '@/services/session'

export const Route = createFileRoute('/_app/student')({
  beforeLoad: requireRole('student'),
})
