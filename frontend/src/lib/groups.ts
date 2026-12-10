import type { QueryClient } from '@tanstack/react-query'

export const refreshRoster = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({
    predicate: ({ queryKey: [key] }) =>
      typeof key === 'string' &&
      (key.startsWith('/groups') ||
        key.startsWith('/students') ||
        key.startsWith('/subjects')),
  })

export const groupLabel = (group: { name: string; subject_name: string }) =>
  `${group.subject_name} · ${group.name}`
