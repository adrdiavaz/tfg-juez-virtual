import { getRouteApi, useNavigate } from '@tanstack/react-router'
import { toast } from 'sonner'
import { useConfirmPasswordResetAuthPasswordResetConfirmPost } from '@/api/generated/auth/auth'
import { InvalidLink } from '@/components/auth/invalid-link'
import { SetPasswordForm } from '@/components/auth/set-password-form'
import { isInvalidLink } from '@/utils/auth'

const route = getRouteApi('/_auth/reset-password')

export function ResetPasswordView() {
  const { token } = route.useSearch()
  const navigate = useNavigate()
  const reset = useConfirmPasswordResetAuthPasswordResetConfirmPost()

  if (!token || isInvalidLink(reset.error)) {
    return <InvalidLink kind="reset" />
  }

  return (
    <SetPasswordForm
      title="Nueva contraseña"
      passwordLabel="Nueva contraseña"
      submitLabel="Guardar contraseña"
      isPending={reset.isPending}
      isError={reset.isError}
      onSubmit={(password) =>
        reset.mutate(
          { data: { token, password } },
          {
            onSuccess: () => {
              toast.success('Contraseña actualizada. Inicia sesión con ella.')
              navigate({ to: '/login' })
            },
          },
        )
      }
    />
  )
}
