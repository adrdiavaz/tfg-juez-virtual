type Named = { first_name: string; last_name: string }

export const fullName = (account: Named) =>
  `${account.first_name} ${account.last_name}`.trim()

export const initials = (account: Named) =>
  `${account.first_name[0] ?? ''}${account.last_name[0] ?? ''}`.toUpperCase()
