import type { ActivitySummary, GroupRef } from '@/api/generated/model'
import { countLabel } from '@/utils/labels'

const pad = (value: number) => String(value).padStart(2, '0')

export function toDateTimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function fromDateTimeLocalValue(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toISOString()
}

export function formatShortDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const now = new Date()
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  if (sameDay) return `hoy, ${time}`
  const month = new Intl.DateTimeFormat('es-ES', { month: 'short' })
    .format(date)
    .replace('.', '')
  const year =
    date.getFullYear() !== now.getFullYear() ? ` ${date.getFullYear()}` : ''
  return `${date.getDate()} ${month}${year}, ${time}`
}

export function formatActivitySchedule(activity: ActivitySummary): string {
  if (activity.status === 'retired') {
    return activity.submission_count > 0 ? 'Retirada con entregas' : 'Retirada'
  }
  if (activity.mode === 'study') {
    return 'Sin fecha de cierre'
  }
  if (activity.status === 'upcoming' && activity.opens_at) {
    return `Abre el ${formatShortDateTime(activity.opens_at)}`
  }
  if (activity.status === 'open' && activity.closes_at) {
    const formatted = formatShortDateTime(activity.closes_at)
    return formatted.startsWith('hoy')
      ? `Cierra ${formatted}`
      : `Cierra el ${formatted}`
  }
  if (activity.status === 'closed' && activity.closes_at) {
    const formatted = formatShortDateTime(activity.closes_at)
    return formatted.startsWith('hoy')
      ? `Cerró ${formatted}`
      : `Cerró el ${formatted}`
  }
  return '—'
}

export function formatGroupsSummary(groups: GroupRef[]): string {
  if (groups.length === 0) return 'Sin grupos asignados'
  return groups.map((g) => g.name).join(', ')
}

export function submissionsLabel(count: number): string {
  return countLabel(count, 'entrega', 'entregas')
}

export function localTimeZoneLabel(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'hora local'
  } catch {
    return 'hora local'
  }
}
