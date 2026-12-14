import type { ReactNode } from 'react'

export function RosterHeader({ actions }: { actions: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <h1 className="text-title font-bold">Alumnos</h1>
      <div className="flex flex-wrap gap-2">{actions}</div>
    </div>
  )
}
