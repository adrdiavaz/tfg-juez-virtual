import type { QueryClient } from '@tanstack/react-query'

export const refreshRoster = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({
    predicate: ({ queryKey: [key] }) =>
      typeof key === 'string' &&
      (key.startsWith('/groups') ||
        key.startsWith('/students') ||
        key.startsWith('/subjects')),
  })
