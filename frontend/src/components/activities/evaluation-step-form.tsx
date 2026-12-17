import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, Lock } from 'lucide-react'
import { useEffect } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import type { ProgrammingLanguage } from '@/api/generated/model'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  DEFAULT_MEMORY_LIMIT_MB,
  DEFAULT_TIME_LIMIT_SECONDS,
  languageLabels,
  MAX_MEMORY_LIMIT_MB,
  MAX_TIME_LIMIT_SECONDS,
  MIN_MEMORY_LIMIT_MB,
  MIN_TIME_LIMIT_SECONDS,
} from '@/constants/activities'
import { evaluationSchema, type EvaluationValues } from '@/types/activities'

type Props = {
  defaultValues: EvaluationValues
  mode: 'create' | 'edit'
  isSaved?: boolean
  lockedBySubmissions?: boolean
  lockedByExam?: boolean
  readOnly?: boolean
  busy?: boolean
  statusText: string
  onDirtyChange?: (dirty: boolean) => void
  onBack: () => void
  onSubmit: (values: EvaluationValues) => void
  onNextWhenLocked?: () => void
}

export function EvaluationStepForm({
  defaultValues,
  mode,
  isSaved = false,
  lockedBySubmissions = false,
  lockedByExam = false,
  readOnly = false,
  busy = false,
  statusText,
  onDirtyChange,
  onBack,
  onSubmit,
  onNextWhenLocked,
}: Props) {
  const {
    register,
    control,
    setValue,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<EvaluationValues>({
    resolver: zodResolver(evaluationSchema),
    defaultValues,
  })

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const selectedLanguage = useWatch({ control, name: 'language' })
  const disabled = lockedBySubmissions || lockedByExam || readOnly
  const footerStatus =
    mode === 'create'
      ? isDirty
        ? 'Cambios sin guardar'
        : isSaved
          ? 'Guardado'
          : statusText
      : isDirty
        ? 'Cambios sin guardar'
        : statusText

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Evaluación</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Lenguaje y límites con los que se ejecutan las soluciones.
        </p>
      </div>

      {(lockedBySubmissions || lockedByExam) && !readOnly && (
        <Alert className="border-warning-border bg-warning-soft text-warning-text">
          <Lock />
          <AlertDescription className="text-current">
            {lockedBySubmissions
              ? 'La configuración está bloqueada porque la actividad ya tiene entregas.'
              : 'La configuración está bloqueada porque el examen ya se ha abierto.'}
          </AlertDescription>
        </Alert>
      )}

      <FieldGroup>
        <Field data-invalid={!!errors.language}>
          <FieldLabel htmlFor="activity-language">Lenguaje</FieldLabel>
          <div className="relative">
            <Select
              value={selectedLanguage}
              items={languageLabels}
              disabled={disabled}
              onValueChange={(value) =>
                setValue('language', value as ProgrammingLanguage, {
                  shouldValidate: true,
                  shouldDirty: true,
                })
              }
            >
              <SelectTrigger
                id="activity-language"
                aria-invalid={!!errors.language}
                className="h-9 w-full bg-card"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(languageLabels).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <FieldError errors={[errors.language]} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field data-invalid={!!errors.time_limit_seconds}>
            <FieldLabel htmlFor="activity-time-limit">
              Límite de tiempo por caso
            </FieldLabel>
            <div className="relative">
              <Input
                id="activity-time-limit"
                type="number"
                min={MIN_TIME_LIMIT_SECONDS}
                max={MAX_TIME_LIMIT_SECONDS}
                disabled={disabled}
                className="pr-10"
                aria-invalid={!!errors.time_limit_seconds}
                {...register('time_limit_seconds', { valueAsNumber: true })}
              />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">
                s
              </span>
            </div>
            <FieldDescription className="text-xs">
              Valor por defecto: {DEFAULT_TIME_LIMIT_SECONDS} s (rango{' '}
              {MIN_TIME_LIMIT_SECONDS}–{MAX_TIME_LIMIT_SECONDS} s).
            </FieldDescription>
            <FieldError errors={[errors.time_limit_seconds]} />
          </Field>

          <Field data-invalid={!!errors.memory_limit_mb}>
            <FieldLabel htmlFor="activity-memory-limit">
              Límite de memoria
            </FieldLabel>
            <div className="relative">
              <Input
                id="activity-memory-limit"
                type="number"
                min={MIN_MEMORY_LIMIT_MB}
                max={MAX_MEMORY_LIMIT_MB}
                disabled={disabled}
                className="pr-12"
                aria-invalid={!!errors.memory_limit_mb}
                {...register('memory_limit_mb', { valueAsNumber: true })}
              />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">
                MB
              </span>
            </div>
            <FieldDescription className="text-xs">
              Valor por defecto: {DEFAULT_MEMORY_LIMIT_MB} MB (rango{' '}
              {MIN_MEMORY_LIMIT_MB}–{MAX_MEMORY_LIMIT_MB} MB).
            </FieldDescription>
            <FieldError errors={[errors.memory_limit_mb]} />
          </Field>
        </div>
      </FieldGroup>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-xs text-muted-foreground">{footerStatus}</p>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={onBack}
          >
            <ArrowLeft /> Anterior
          </Button>
          {!disabled ? (
            <Button
              type="submit"
              disabled={busy || (mode === 'edit' && !isDirty)}
            >
              {mode === 'create' ? 'Guardar y continuar' : 'Guardar'}
            </Button>
          ) : (
            onNextWhenLocked && (
              <Button type="button" disabled={busy} onClick={onNextWhenLocked}>
                Siguiente
              </Button>
            )
          )}
        </div>
      </div>
    </form>
  )
}
