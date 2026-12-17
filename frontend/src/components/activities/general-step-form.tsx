import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from '@tanstack/react-router'
import { Lock } from 'lucide-react'
import { useEffect } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import type { SubjectOut } from '@/api/generated/model'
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
import { Textarea } from '@/components/ui/textarea'
import { generalInfoSchema, type GeneralInfoValues } from '@/types/activities'

type Props = {
  subjects: SubjectOut[]
  defaultValues: {
    subject_id: number | null
    title: string
    statement: string
  }
  mode: 'create' | 'edit'
  isSaved?: boolean
  lockedBySubmissions?: boolean
  lockedByRole?: boolean
  lockedByExam?: boolean
  hasAssignedGroups?: boolean
  readOnly?: boolean
  busy?: boolean
  statusText: string
  onDirtyChange?: (dirty: boolean) => void
  onSubmit: (values: GeneralInfoValues) => void
}

export function GeneralStepForm({
  subjects,
  defaultValues,
  mode,
  isSaved = false,
  lockedBySubmissions = false,
  lockedByRole = false,
  lockedByExam = false,
  hasAssignedGroups = false,
  readOnly = false,
  busy = false,
  statusText,
  onDirtyChange,
  onSubmit,
}: Props) {
  const {
    register,
    control,
    setValue,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<GeneralInfoValues>({
    resolver: zodResolver(generalInfoSchema),
    defaultValues: {
      subject_id: defaultValues.subject_id ?? subjects[0]?.id ?? 0,
      title: defaultValues.title,
      statement: defaultValues.statement,
    },
  })

  const selectedSubjectId = useWatch({ control, name: 'subject_id' })
  useEffect(() => {
    if (selectedSubjectId <= 0 && subjects.length > 0) {
      setValue('subject_id', subjects[0].id, {
        shouldValidate: true,
        shouldDirty: false,
      })
    }
  }, [selectedSubjectId, subjects, setValue])

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const subjectItems = Object.fromEntries(
    subjects.map((subject) => [String(subject.id), subject.name]),
  )
  const subjectLocked = lockedBySubmissions || lockedByRole || lockedByExam
  const subjectDisabled = subjectLocked || readOnly || subjects.length === 0
  const subjectLockMessage = lockedBySubmissions
    ? 'La asignatura está bloqueada porque la actividad ya tiene entregas.'
    : lockedByExam
      ? 'La asignatura está bloqueada porque el examen ya se ha abierto.'
      : 'Solo un profesor de la asignatura puede cambiarla.'
  const willClearGroups =
    mode === 'edit' &&
    hasAssignedGroups &&
    defaultValues.subject_id !== null &&
    selectedSubjectId > 0 &&
    selectedSubjectId !== defaultValues.subject_id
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
        <h2 className="text-xl font-semibold">Información general</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Asignatura, título y enunciado que verán los estudiantes.
        </p>
      </div>

      {subjects.length === 0 && mode === 'create' && (
        <Alert className="border-warning-border bg-warning-soft text-warning-text">
          <AlertDescription className="text-current">
            Necesitas gestionar al menos una asignatura antes de crear una
            actividad.{' '}
            <Link to="/teacher/subjects" className="font-semibold underline">
              Ir a Asignaturas
            </Link>
          </AlertDescription>
        </Alert>
      )}

      {subjectLocked && !readOnly && (
        <Alert className="border-warning-border bg-warning-soft text-warning-text">
          <Lock />
          <AlertDescription className="text-current">
            {subjectLockMessage} Puedes seguir editando el título y el
            enunciado.
          </AlertDescription>
        </Alert>
      )}

      <FieldGroup>
        <Field data-invalid={!!errors.subject_id}>
          <FieldLabel htmlFor="activity-subject">Asignatura</FieldLabel>
          <div className="relative">
            <Select
              value={selectedSubjectId > 0 ? String(selectedSubjectId) : ''}
              items={subjectItems}
              disabled={subjectDisabled}
              onValueChange={(value) =>
                setValue('subject_id', value ? Number(value) : 0, {
                  shouldValidate: true,
                  shouldDirty: true,
                })
              }
            >
              <SelectTrigger
                id="activity-subject"
                aria-invalid={!!errors.subject_id}
                className="h-9 w-full bg-card"
              >
                <SelectValue placeholder="Selecciona una asignatura" />
              </SelectTrigger>
              <SelectContent>
                {subjects.map((subject) => (
                  <SelectItem key={subject.id} value={String(subject.id)}>
                    {subject.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {(lockedBySubmissions || lockedByRole) && (
            <FieldDescription className="flex items-center gap-1.5 text-xs">
              <Lock className="size-3" aria-hidden /> Los profesores de esta
              asignatura controlan la actividad.
            </FieldDescription>
          )}
          {willClearGroups && (
            <FieldDescription className="text-xs text-warning-text">
              Al cambiar de asignatura se quitarán los grupos asignados
              actualmente.
            </FieldDescription>
          )}
          <FieldError errors={[errors.subject_id]} />
        </Field>

        <Field data-invalid={!!errors.title}>
          <FieldLabel htmlFor="activity-title">Título</FieldLabel>
          <Input
            id="activity-title"
            disabled={readOnly}
            aria-invalid={!!errors.title}
            placeholder="Ej. Ordenación de vectores"
            {...register('title')}
          />
          <FieldError errors={[errors.title]} />
        </Field>

        <Field data-invalid={!!errors.statement}>
          <FieldLabel htmlFor="activity-statement">Enunciado</FieldLabel>
          <Textarea
            id="activity-statement"
            disabled={readOnly}
            aria-invalid={!!errors.statement}
            rows={8}
            className="min-h-40"
            placeholder="Describe el problema, el formato de entrada y la salida esperada."
            {...register('statement')}
          />
          <FieldDescription className="text-xs">
            Los casos de prueba públicos se añaden en el paso «Casos de prueba».
          </FieldDescription>
          <FieldError errors={[errors.statement]} />
        </Field>
      </FieldGroup>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-xs text-muted-foreground">{footerStatus}</p>
        {!readOnly && (
          <Button
            type="submit"
            disabled={
              busy || subjects.length === 0 || (mode === 'edit' && !isDirty)
            }
          >
            {mode === 'create' ? 'Guardar y continuar' : 'Guardar'}
          </Button>
        )}
      </div>
    </form>
  )
}
