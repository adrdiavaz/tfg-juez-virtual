import type { JobStatus, Verdict } from '@/api/generated/model'
import { Badge } from '@/components/ui/badge'
import { pendingUi, verdictUi } from '@/constants/verdicts'

export function VerdictBadge({
  status,
  verdict,
}: {
  status: JobStatus
  verdict: Verdict | null
}) {
  const ui =
    status !== 'finished' ? pendingUi[status] : verdict && verdictUi[verdict]
  if (!ui) return null
  return (
    <Badge variant={ui.variant}>
      <ui.icon aria-hidden /> {ui.label}
    </Badge>
  )
}
