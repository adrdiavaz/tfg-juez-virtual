import { createFileRoute } from '@tanstack/react-router'
import { getActivationInfoAuthActivationGetQueryOptions } from '@/api/generated/auth/auth'
import { tokenSearchSchema } from '@/types/auth'
import { isInvalidLink } from '@/utils/auth'
import { ActivateView } from '@/views/auth/activate-view'

export const Route = createFileRoute('/_auth/activate')({
  validateSearch: tokenSearchSchema,
  loaderDeps: ({ search }) => ({ token: search.token }),
  loader: async ({ context, deps }) => {
    if (!deps.token) return null
    return context.queryClient
      .query(
        getActivationInfoAuthActivationGetQueryOptions(
          { token: deps.token },
          { query: { retry: false } },
        ),
      )
      .catch((error: unknown) => {
        if (isInvalidLink(error)) return null
        throw error
      })
  },
  component: ActivateView,
})
