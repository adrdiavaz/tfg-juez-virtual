import type { QueryClient } from '@tanstack/react-query'
import { redirect } from '@tanstack/react-router'
import { isAxiosError } from 'axios'
import { getMeAuthMeGetQueryOptions } from '@/api/generated/auth/auth'
import type { Role, UserPublic } from '@/api/generated/model'
import { homeByRole } from '@/constants/auth'

export const meQueryOptions = getMeAuthMeGetQueryOptions({
  query: { retry: false, staleTime: Infinity },
})

export const getSession = (queryClient: QueryClient) =>
  queryClient.query(meQueryOptions).catch((error: unknown) => {
    if (isAxiosError(error) && error.response?.status === 401) return null
    throw error
  })

export const requireRole =
  (role: Role) =>
  ({ context }: { context: { user: UserPublic } }) => {
    if (context.user.role !== role) {
      throw redirect({ to: homeByRole[context.user.role] })
    }
  }
