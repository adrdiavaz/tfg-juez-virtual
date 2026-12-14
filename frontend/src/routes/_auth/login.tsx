import { createFileRoute, redirect } from '@tanstack/react-router'
import { LoginForm } from '@/components/auth/login-form'
import { getSession } from '@/services/session'
import { homeByRole } from '@/constants/auth'

export const Route = createFileRoute('/_auth/login')({
  beforeLoad: async ({ context }) => {
    const user = await getSession(context.queryClient)
    if (user) throw redirect({ to: homeByRole[user.role] })
  },
  component: LoginForm,
})
