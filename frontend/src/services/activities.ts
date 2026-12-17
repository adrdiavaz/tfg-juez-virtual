import type { QueryClient } from '@tanstack/react-query'

export const refreshActivities = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({
    predicate: ({ queryKey: [key] }) =>
      typeof key === 'string' && key.startsWith('/activities'),
  })
