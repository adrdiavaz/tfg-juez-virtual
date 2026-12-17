import type { ActivityMode, ActivityStatus } from '@/api/generated/model'
import { Badge } from '@/components/ui/badge'
import { modeUi, statusUi } from '@/constants/activities'

export function ActivityModeBadge({ mode }: { mode: ActivityMode }) {
  const ui = modeUi[mode]
  return (
    <Badge variant={ui.variant}>
      <ui.icon aria-hidden /> {ui.label}
    </Badge>
  )
}

export function ActivityStatusBadge({ status }: { status: ActivityStatus }) {
  const ui = statusUi[status]
  return (
    <Badge variant={ui.variant}>
      <ui.icon aria-hidden /> {ui.label}
    </Badge>
  )
}
