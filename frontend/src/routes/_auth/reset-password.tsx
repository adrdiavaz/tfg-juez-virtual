import { createFileRoute } from '@tanstack/react-router'
import { tokenSearchSchema } from '@/types/auth'
import { ResetPasswordView } from '@/views/auth/reset-password-view'

export const Route = createFileRoute('/_auth/reset-password')({
  validateSearch: tokenSearchSchema,
  component: ResetPasswordView,
})
