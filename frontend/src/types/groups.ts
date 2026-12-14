import { z } from 'zod'

export const groupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Introduce el nombre del grupo.')
    .max(100, 'El nombre no puede superar los 100 caracteres.'),
})

export type GroupValues = z.infer<typeof groupSchema>

export const groupFilterSchema = z.number().int().optional().catch(undefined)
