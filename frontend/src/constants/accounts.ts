import { Check, Mail, Power, type LucideIcon } from 'lucide-react'
import type { AccountStatus } from '@/api/generated/model'
import type { StatusFilter } from '@/types/shared'

export const statusUi: Record<
  AccountStatus,
  {
    label: string
    variant: 'success' | 'warning' | 'neutral'
    icon: LucideIcon
  }
> = {
  active: { label: 'Activa', variant: 'success', icon: Check },
  pending: { label: 'Pendiente de activación', variant: 'warning', icon: Mail },
  disabled: { label: 'Desactivada', variant: 'neutral', icon: Power },
}

export const statusFilterLabels: Record<StatusFilter, string> = {
  all: 'Todos los estados',
  active: statusUi.active.label,
  pending: statusUi.pending.label,
  disabled: statusUi.disabled.label,
}
