import { apiErrorCode } from '@/api/errors'
import { loginErrorByCode, loginErrors } from '@/constants/auth'

export function loginError(error: unknown) {
  const variant = loginErrorByCode[apiErrorCode(error) ?? ''] ?? null
  return variant
    ? { variant, message: loginErrors[variant] }
    : {
        variant: 'invalid' as const,
        message: 'No se pudo iniciar sesión. Inténtalo de nuevo más tarde.',
      }
}

export const isInvalidLink = (error: unknown) =>
  apiErrorCode(error) === 'invalid_link'
