import { z } from 'zod'

export const accountSchema = z.object({
  first_name: z.string().trim().min(1, 'Introduce el nombre.').max(255),
  last_name: z.string().trim().min(1, 'Introduce los apellidos.').max(255),
  identifier: z
    .string()
    .trim()
    .min(1, 'Introduce el identificador o el nombre de usuario.')
    .max(255),
  email: z
    .string()
    .trim()
    .pipe(z.email('Introduce un correo electrónico válido.')),
})

export type AccountValues = z.infer<typeof accountSchema>
