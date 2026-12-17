import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, BookOpen, Lock, Timer, User, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import type { ActivityModality, ActivityMode } from '@/api/generated/model'
import { DateTimePicker } from '@/components/shared/date-time-picker'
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
import { modalityUi, modeUi } from '@/constants/activities'
import { cn } from '@/lib/utils'
import {
  availabilitySchema,
  extendCloseSchema,
  type AvailabilityValues,
  type ExtendCloseValues,
} from '@/types/activities'
import { formatShortDateTime, localTimeZoneLabel } from '@/utils/activities'

type Props = {
  defaultValues: AvailabilityValues
  mode: 'create' | 'edit'
  isSaved?: boolean
  hasSubmissions?: boolean
  isExamOpened?: boolean
  isExamOpenNow?: boolean
  currentClosesAt?: string | null
  readOnly?: boolean
  busy?: boolean
  statusText: string
  onDirtyChange?: (dirty: boolean) => void
  onBack: () => void
  onSubmit: (values: AvailabilityValues) => void
  onNextWhenLocked?: () => void
  onExtendClose?: (closesAtLocal: string) => Promise<void>
}

export function AvailabilityStepForm({
  defaultValues,
  mode,
  isSaved = false,
  hasSubmissions = false,
  isExamOpened = false,
  isExamOpenNow = false,
  currentClosesAt = null,
  readOnly = false,
  busy = false,
  statusText,
  onDirtyChange,
  onBack,
  onSubmit,
  onNextWhenLocked,
  onExtendClose,
}: Props) {
  const {
    control,
    setValue,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<AvailabilityValues>({
    resolver: zodResolver(availabilitySchema),
    defaultValues,
  })

  const extendForm = useForm<ExtendCloseValues>({
    resolver: zodResolver(extendCloseSchema),
    defaultValues: { closes_at: '' },
  })
  const [extendError, setExtendError] = useState<string | null>(null)

  const selectedMode = useWatch({ control, name: 'mode' })
  const selectedModality = useWatch({ control, name: 'modality' })
  const opensAt = useWatch({ control, name: 'opens_at' })
  const closesAt = useWatch({ control, name: 'closes_at' })
  const extendClosesAt = useWatch({
    control: extendForm.control,
    name: 'closes_at',
  })

  useEffect(() => {
    onDirtyChange?.(isDirty || extendForm.formState.isDirty)
  }, [isDirty, extendForm.formState.isDirty, onDirtyChange])

  const modeLocked = hasSubmissions || isExamOpened || readOnly
  const modalityLocked = hasSubmissions || isExamOpened || readOnly
  const datesLocked = isExamOpened || readOnly
  const allLocked =
    modeLocked && modalityLocked && (selectedMode === 'study' || datesLocked)
  const tz = localTimeZoneLabel()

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

  const handleExtendSubmit = extendForm.handleSubmit(async (values) => {
    setExtendError(null)
    if (
      currentClosesAt &&
      Date.parse(values.closes_at) <= Date.parse(currentClosesAt)
    ) {
      setExtendError('Debe ser posterior al cierre vigente.')
      return
    }
    if (onExtendClose) {
      try {
        await onExtendClose(values.closes_at)
        extendForm.reset({ closes_at: '' })
      } catch (err) {
        if (err instanceof Error) setExtendError(err.message)
      }
    }
  })

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
        <div>
          <h2 className="text-xl font-semibold">Modo y disponibilidad</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {isExamOpened && !readOnly
              ? 'El examen ya se ha abierto: el modo, la modalidad, la apertura y el cierre no se modifican y el cierre solo puede ampliarse mientras siga abierto.'
              : 'Modo de evaluación, modalidad y, en examen, el periodo de realización.'}
          </p>
        </div>

        {(hasSubmissions || isExamOpened) && !readOnly && (
          <Alert className="border-warning-border bg-warning-soft text-warning-text">
            <Lock />
            <AlertDescription className="text-current">
              {hasSubmissions
                ? 'Con entregas no se puede cambiar el modo ni la modalidad.'
                : 'El examen ya se ha abierto y su configuración de disponibilidad está bloqueada.'}
            </AlertDescription>
          </Alert>
        )}

        <FieldGroup>
          {modeLocked ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel>Modo</FieldLabel>
                <div className="relative">
                  <Input
                    disabled
                    value={modeUi[selectedMode].label}
                    aria-label="Modo"
                  />
                  <Lock
                    className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden
                  />
                </div>
              </Field>
              <Field>
                <FieldLabel>Modalidad</FieldLabel>
                <div className="relative">
                  <Input
                    disabled
                    value={modalityUi[selectedModality].label}
                    aria-label="Modalidad"
                  />
                  <Lock
                    className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden
                  />
                </div>
              </Field>
            </div>
          ) : (
            <>
              <Field>
                <FieldLabel>Modo</FieldLabel>
                <div
                  role="radiogroup"
                  aria-label="Modo"
                  className="grid gap-3 sm:grid-cols-2"
                >
                  {(['study', 'exam'] as ActivityMode[]).map((option) => {
                    const active = selectedMode === option
                    const Icon = option === 'study' ? BookOpen : Timer
                    return (
                      <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() =>
                          setValue('mode', option, {
                            shouldValidate: true,
                            shouldDirty: true,
                          })
                        }
                        className={cn(
                          'flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                          active
                            ? 'border-primary bg-primary-soft/40'
                            : 'border-border bg-card hover:bg-muted/50',
                        )}
                      >
                        <span
                          className={cn(
                            'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border',
                            active
                              ? 'border-primary bg-primary'
                              : 'border-input bg-background',
                          )}
                        >
                          {active && (
                            <span className="size-1.5 rounded-full bg-primary-foreground" />
                          )}
                        </span>
                        <Icon
                          className="mt-0.5 size-4 shrink-0 text-primary"
                          aria-hidden
                        />
                        <span className="space-y-0.5">
                          <span className="block text-sm font-semibold">
                            {modeUi[option].label}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {modeUi[option].description}
                          </span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </Field>

              <Field>
                <FieldLabel>Modalidad</FieldLabel>
                <div
                  role="radiogroup"
                  aria-label="Modalidad"
                  className="grid gap-3 sm:grid-cols-2"
                >
                  {(['individual', 'team'] as ActivityModality[]).map(
                    (option) => {
                      const active = selectedModality === option
                      const Icon = option === 'individual' ? User : Users
                      return (
                        <button
                          key={option}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() =>
                            setValue('modality', option, {
                              shouldValidate: true,
                              shouldDirty: true,
                            })
                          }
                          className={cn(
                            'flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                            active
                              ? 'border-primary bg-primary-soft/40'
                              : 'border-border bg-card hover:bg-muted/50',
                          )}
                        >
                          <span
                            className={cn(
                              'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border',
                              active
                                ? 'border-primary bg-primary'
                                : 'border-input bg-background',
                            )}
                          >
                            {active && (
                              <span className="size-1.5 rounded-full bg-primary-foreground" />
                            )}
                          </span>
                          <Icon
                            className="mt-0.5 size-4 shrink-0 text-primary"
                            aria-hidden
                          />
                          <span className="space-y-0.5">
                            <span className="block text-sm font-semibold">
                              {modalityUi[option].label}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              {modalityUi[option].description}
                            </span>
                          </span>
                        </button>
                      )
                    },
                  )}
                </div>
              </Field>
            </>
          )}

          {selectedMode === 'exam' && (
            <div className="space-y-2">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={!!errors.opens_at}>
                  <FieldLabel htmlFor="activity-opens-at">Apertura</FieldLabel>
                  <DateTimePicker
                    id="activity-opens-at"
                    value={opensAt}
                    disabled={datesLocked}
                    disablePastDates={!datesLocked}
                    invalid={!!errors.opens_at}
                    onChange={(next) =>
                      setValue('opens_at', next, {
                        shouldValidate: true,
                        shouldDirty: true,
                      })
                    }
                  />
                  <FieldError errors={[errors.opens_at]} />
                </Field>

                <Field data-invalid={!!errors.closes_at}>
                  <FieldLabel htmlFor="activity-closes-at">
                    {datesLocked ? 'Cierre vigente' : 'Cierre'}
                  </FieldLabel>
                  <DateTimePicker
                    id="activity-closes-at"
                    value={closesAt}
                    disabled={datesLocked}
                    disablePastDates={!datesLocked}
                    invalid={!!errors.closes_at}
                    onChange={(next) =>
                      setValue('closes_at', next, {
                        shouldValidate: true,
                        shouldDirty: true,
                      })
                    }
                  />
                  <FieldError errors={[errors.closes_at]} />
                </Field>
              </div>
              <p className="text-xs text-muted-foreground">
                Hora local ({tz}). Se guarda con zona horaria.
              </p>
            </div>
          )}
        </FieldGroup>

        {!isExamOpenNow && (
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
              {!allLocked ? (
                <Button
                  type="submit"
                  disabled={busy || (mode === 'edit' && !isDirty)}
                >
                  {mode === 'create' ? 'Guardar y continuar' : 'Guardar'}
                </Button>
              ) : (
                onNextWhenLocked && (
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={onNextWhenLocked}
                  >
                    Siguiente
                  </Button>
                )
              )}
            </div>
          </div>
        )}
      </form>

      {isExamOpenNow && !readOnly && onExtendClose && (
        <form
          onSubmit={handleExtendSubmit}
          noValidate
          className="space-y-4 rounded-lg border bg-card p-5"
        >
          <div>
            <h3 className="text-sm font-semibold">Ampliar el cierre</h3>
            {currentClosesAt && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                Cierre actual: {formatShortDateTime(currentClosesAt)} ({tz}).
              </p>
            )}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field
              className="flex-1"
              data-invalid={
                !!extendForm.formState.errors.closes_at || !!extendError
              }
            >
              <FieldLabel htmlFor="activity-extend-close">
                Nuevo cierre
              </FieldLabel>
              <DateTimePicker
                id="activity-extend-close"
                value={extendClosesAt}
                disablePastDates
                invalid={
                  !!extendForm.formState.errors.closes_at || !!extendError
                }
                onChange={(next) => {
                  setExtendError(null)
                  extendForm.setValue('closes_at', next, {
                    shouldValidate: true,
                    shouldDirty: true,
                  })
                }}
              />
              <FieldDescription className="text-xs">
                Debe ser posterior al cierre vigente ({tz}).
              </FieldDescription>
              <FieldError
                errors={[
                  extendForm.formState.errors.closes_at,
                  extendError ? { message: extendError } : undefined,
                ]}
              />
            </Field>
            <Button
              type="submit"
              variant="secondary"
              disabled={busy || !extendClosesAt}
            >
              Ampliar cierre
            </Button>
          </div>
        </form>
      )}

      {isExamOpenNow && (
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
            {onNextWhenLocked && (
              <Button type="button" disabled={busy} onClick={onNextWhenLocked}>
                Siguiente
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
