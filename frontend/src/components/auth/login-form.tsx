import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Lock, User } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { useLoginAuthLoginPost } from '@/api/generated/auth/auth'
import { authCardClass, homeByRole, loginAlertStyle } from '@/constants/auth'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { loginError } from '@/utils/auth'
import { meQueryOptions } from '@/services/session'
import { loginSchema, type LoginValues } from '@/types/auth'

export function LoginForm() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const login = useLoginAuthLoginPost()
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) })

  const error = login.isError ? loginError(login.error) : null
  const style = error && loginAlertStyle[error.variant]

  const onSubmit = (data: LoginValues) =>
    login.mutate(
      { data: { credential: data.credential, password: data.password } },
      {
        onSuccess: (user) => {
          queryClient.setQueryData(meQueryOptions.queryKey, user)
          navigate({ to: homeByRole[user.role] })
        },
      },
    )

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className={authCardClass}
    >
      <h1 className="text-title font-bold">Inicia sesión</h1>

      {error && style && (
        <Alert
          variant={error.variant === 'invalid' ? 'destructive' : 'default'}
          className={style.className}
        >
          <style.icon />
          <AlertDescription className="text-current">
            {error.message}
          </AlertDescription>
        </Alert>
      )}

      <FieldGroup className="gap-5">
        <Field data-invalid={!!errors.credential}>
          <FieldLabel htmlFor="credential">
            Identificador, usuario o correo
          </FieldLabel>
          <div className="relative">
            <User className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="credential"
              autoComplete="username"
              className="pl-9"
              aria-invalid={!!errors.credential || error?.variant === 'invalid'}
              {...register('credential')}
            />
          </div>
          <FieldError errors={[errors.credential]} />
        </Field>
        <Field data-invalid={!!errors.password}>
          <FieldLabel htmlFor="password">Contraseña</FieldLabel>
          <div className="relative">
            <Lock className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              className="pl-9"
              aria-invalid={!!errors.password || error?.variant === 'invalid'}
              {...register('password')}
            />
          </div>
          <FieldError errors={[errors.password]} />
          <Link
            to="/forgot-password"
            className="self-start text-sm font-medium text-primary"
          >
            ¿Has olvidado tu contraseña?
          </Link>
        </Field>
      </FieldGroup>

      <Button type="submit" disabled={login.isPending}>
        Iniciar sesión
      </Button>
    </form>
  )
}
