import type { LucideIcon } from 'lucide-react'
import { z } from 'zod'
import type { AccountStatus } from '@/api/generated/model'

export type StatusFilter = 'all' | AccountStatus

export type RowAction = {
  label: string
  icon: LucideIcon
  onSelect: () => void
  destructive?: boolean
}

export const rosterSearchSchema = z.object({
  page: z.number().int().min(1).optional().catch(undefined),
  q: z.string().optional().catch(undefined),
  status: z.enum(['pending', 'active', 'disabled']).optional().catch(undefined),
})
