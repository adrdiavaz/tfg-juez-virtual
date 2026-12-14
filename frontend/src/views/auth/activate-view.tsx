import { getRouteApi, useNavigate } from '@tanstack/react-router'
import { toast } from 'sonner'
import { useActivateAuthActivationPost } from '@/api/generated/auth/auth'
import { InvalidLink } from '@/components/auth/invalid-link'
import { SetPasswordForm } from '@/components/auth/set-password-form'
import { isInvalidLink } from '@/utils/auth'

const route = getRouteApi('/_auth/activate')

export function ActivateView() {
  const { token } = route.useSearch()
  const info = route.useLoaderData()
  const navigate = useNavigate()
  const activate = useActivateAuthActivationPost()

  if (!info || isInvalidLink(activate.error)) {
    return <InvalidLink kind="activation" />
  }

  return (
    <SetPasswordForm
      title="Activa tu cuenta"
      email={info.email}
      submitLabel="Activar cuenta"
      isPending={activate.isPending}
      isError={activate.isError}
      onSubmit={(password) =>
        activate.mutate(
          { data: { token, password } },
          {
            onSuccess: () => {
              toast.success('Cuenta activada. Ya puedes iniciar sesión.')
              navigate({ to: '/login' })
            },
          },
        )
      }
    />
  )
}
