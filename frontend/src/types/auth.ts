import { z } from 'zod'

export type LoginErrorVariant = 'invalid' | 'pending' | 'disabled'

export const passwordSchema = z
  .string()
  .min(8, 'La contraseña debe tener al menos 8 caracteres.')
  .max(128, 'La contraseña no puede superar los 128 caracteres.')

export const loginSchema = z.object({
  credential: z
    .string()
    .trim()
    .min(1, 'Introduce tu identificador, usuario o correo')
    .max(255),
  password: z.string().min(1, 'Introduce tu contraseña').max(128),
})

export type LoginValues = z.infer<typeof loginSchema>

export const forgotPasswordSchema = z.object({
  credential: z
    .string()
    .trim()
    .min(1, 'Introduce tu identificador o tu correo')
    .max(255),
})

export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>

export const setPasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, {
    path: ['confirm'],
    message: 'Las contraseñas no coinciden.',
  })

export type SetPasswordValues = z.infer<typeof setPasswordSchema>

export const tokenSearchSchema = z.object({ token: z.string().catch('') })
