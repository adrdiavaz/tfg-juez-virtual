import { groupFilterSchema } from '@/types/groups'
import { rosterSearchSchema } from '@/types/shared'

export const studentsSearchSchema = rosterSearchSchema.extend({
  group: groupFilterSchema,
})
