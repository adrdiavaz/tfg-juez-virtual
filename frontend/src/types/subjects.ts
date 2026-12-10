import { z } from 'zod'
import { groupFilterSchema } from '@/types/groups'

export const subjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Introduce el nombre de la asignatura.')
    .max(100, 'El nombre no puede superar los 100 caracteres.'),
})

export type SubjectValues = z.infer<typeof subjectSchema>

export const subjectSearchSchema = z.object({ group: groupFilterSchema })
