import { CircleAlert, Mail, Power } from 'lucide-react'
import type { Role } from '@/api/generated/model'
import type { LoginErrorVariant } from '@/types/auth'

export const authCardClass = 'flex w-full max-w-110 flex-col gap-5 p-10'

export const homeByRole = {
  student: '/student',
  teacher: '/teacher',
  admin: '/admin/teachers',
} as const satisfies Record<Role, string>

export const roleLabel: Record<Role, string> = {
  student: 'Estudiante',
  teacher: 'Profesor',
  admin: 'Administrador',
}

export const loginErrors: Record<LoginErrorVariant, string> = {
  invalid:
    'No es posible iniciar sesión con estos datos. Revisa el identificador y la contraseña.',
  pending:
    'Tu cuenta está pendiente de activación. Actívala desde el enlace que recibiste por correo; si no lo encuentras, pide que te reenvíen la invitación.',
  disabled: 'Esta cuenta está desactivada y no puede iniciar sesión.',
}

export const loginErrorByCode: Record<string, LoginErrorVariant> = {
  invalid_credentials: 'invalid',
  account_pending: 'pending',
  account_disabled: 'disabled',
}

export const loginAlertStyle = {
  invalid: {
    icon: CircleAlert,
    className: 'border-destructive/30 bg-destructive-soft',
  },
  pending: {
    icon: Mail,
    className: 'border-primary/30 bg-primary-soft text-primary',
  },
  disabled: { icon: Power, className: 'bg-muted' },
} satisfies Record<LoginErrorVariant, object>

export const invalidLinkContent = {
  activation: {
    description:
      'Este enlace de activación no es válido o la cuenta ya está activa.',
    hint: 'Si tu cuenta sigue pendiente, pide al profesor o al administrador que te reenvíe la invitación. Si ya está activa, inicia sesión.',
    to: '/login',
    action: 'Ir a iniciar sesión',
  },
  reset: {
    description:
      'Este enlace de restablecimiento no es válido, ha caducado o ya se ha usado.',
    hint: 'Solicita un enlace nuevo para restablecer tu contraseña.',
    to: '/forgot-password',
    action: 'Solicitar un enlace nuevo',
  },
} as const
