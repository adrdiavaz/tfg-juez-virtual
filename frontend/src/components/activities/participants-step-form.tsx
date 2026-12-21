import { Link } from '@tanstack/react-router'
import { ArrowLeft, Lock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import type { GroupOut } from '@/api/generated/model'
import { GroupPicker } from '@/components/groups/group-picker'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'

type Props = {
  subjectId: number | null
  groups: GroupOut[]
  defaultGroupIds: number[]
  mode: 'create' | 'edit'
  isSaved?: boolean
  isExamOpened?: boolean
  canCreateGroups?: boolean
  lockedGroupIds?: number[]
  readOnly?: boolean
  busy?: boolean
  statusText: string
  onDirtyChange?: (dirty: boolean) => void
  onBack: () => void
  onSubmit: (groupIds: number[]) => void
}

function sameSelection(a: number[], b: number[]) {
  if (a.length !== b.length) return false
  const setB = new Set(b)
  return a.every((id) => setB.has(id))
}

export function ParticipantsStepForm({
  subjectId,
  groups,
  defaultGroupIds,
  mode,
  isSaved = false,
  isExamOpened = false,
  canCreateGroups = true,
  lockedGroupIds = [],
  readOnly = false,
  busy = false,
  statusText,
  onDirtyChange,
  onBack,
  onSubmit,
}: Props) {
  const [selectedIds, setSelectedIds] = useState<number[]>(defaultGroupIds)
  const isDirty = !sameSelection(selectedIds, defaultGroupIds)

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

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

  const handleGroupChange = (next: number[]) => {
    if (isExamOpened && lockedGroupIds.length > 0) {
      const missing = lockedGroupIds.filter((id) => !next.includes(id))
      if (missing.length > 0) {
        toast.error('No puedes retirar grupos una vez abierto el examen.')
        setSelectedIds([...next, ...missing])
        return
      }
    }
    setSelectedIds(next)
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Participantes</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Grupos de la asignatura a los que va dirigida la actividad.
        </p>
      </div>

      {isExamOpened && !readOnly && (
        <Alert className="border-warning-border bg-warning-soft text-warning-text">
          <Lock />
          <AlertDescription className="text-current">
            Una vez abierto el examen puedes añadir grupos nuevos, pero no
            retirar los que ya están asignados.
          </AlertDescription>
        </Alert>
      )}

      {!subjectId ? (
        <Alert>
          <AlertDescription>
            Selecciona primero una asignatura en «Información general» para
            elegir sus grupos.
          </AlertDescription>
        </Alert>
      ) : groups.length === 0 ? (
        <Alert>
          <AlertDescription>
            {canCreateGroups ? (
              <>
                Esta asignatura aún no tiene grupos. Puedes guardar la actividad
                sin grupos o{' '}
                <Link
                  to="/teacher/subjects/$subjectId"
                  params={{ subjectId: String(subjectId) }}
                  className="font-semibold underline"
                >
                  crear un grupo en la asignatura
                </Link>
                .
              </>
            ) : (
              'Esta asignatura aún no tiene grupos.'
            )}
          </AlertDescription>
        </Alert>
      ) : (
        <Field>
          <FieldLabel htmlFor="activity-groups">Grupos asignados</FieldLabel>
          {readOnly ? (
            <p className="text-sm text-muted-foreground">
              {groups
                .filter((g) => selectedIds.includes(g.id))
                .map((g) => g.name)
                .join(', ') || 'Sin grupos asignados'}
            </p>
          ) : (
            <GroupPicker
              id="activity-groups"
              groups={groups}
              value={selectedIds}
              onChange={handleGroupChange}
            />
          )}
          <FieldDescription className="text-xs">
            La asignación individual de alumnos y la formación de equipos
            estarán disponibles en próximas actualizaciones.
          </FieldDescription>
        </Field>
      )}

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
          {!readOnly && (
            <Button
              type="button"
              disabled={busy || (mode === 'edit' && !isDirty)}
              onClick={() => onSubmit(selectedIds)}
            >
              {mode === 'create' ? 'Guardar y continuar' : 'Guardar'}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
