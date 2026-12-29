import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { languageLabels, modalityUi, modeUi } from '@/constants/activities'
import type { ActivityDraft, ActivityStep } from '@/types/activities'
import { formatShortDateTime } from '@/utils/activities'

type Props = {
  draft: ActivityDraft
  subjectName: string
  groupNames: string[]
  casesSummary: string
  mode: 'create' | 'edit'
  busy?: boolean
  statusText: string
  onEditStep: (step: ActivityStep) => void
  onBack: () => void
  onConfirm?: () => void
}

function SummarySection({
  title,
  onEdit,
  rows,
}: {
  title: string
  onEdit: () => void
  rows: { label: string; value: string }[]
}) {
  return (
    <section className="space-y-3 border-b pb-4 last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-bold">{title}</h3>
        <Button
          type="button"
          variant="ghost"
          className="h-7 px-2 text-xs text-primary"
          onClick={onEdit}
        >
          Editar
        </Button>
      </div>
      <dl className="grid gap-2 text-sm sm:grid-cols-[160px_1fr]">
        {rows.map((row) => (
          <div key={row.label} className="contents">
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd className="font-medium">{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export function ReviewStep({
  draft,
  subjectName,
  groupNames,
  casesSummary,
  mode,
  busy = false,
  statusText,
  onEditStep,
  onBack,
  onConfirm,
}: Props) {
  const modeRows = [
    { label: 'Modo', value: modeUi[draft.mode].label },
    { label: 'Modalidad', value: modalityUi[draft.modality].label },
  ]
  if (draft.mode === 'exam' && draft.opens_at && draft.closes_at) {
    modeRows.push(
      { label: 'Apertura', value: formatShortDateTime(draft.opens_at) },
      { label: 'Cierre', value: formatShortDateTime(draft.closes_at) },
    )
  }

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">Revisión</h2>

      <div className="space-y-5">
        <SummarySection
          title="Información general"
          onEdit={() => onEditStep('general')}
          rows={[
            { label: 'Asignatura', value: subjectName || 'Sin seleccionar' },
            { label: 'Título', value: draft.title || 'Sin completar' },
            {
              label: 'Enunciado',
              value: draft.statement.trim() ? 'Completado' : 'Sin completar',
            },
          ]}
        />

        <SummarySection
          title="Modo y disponibilidad"
          onEdit={() => onEditStep('availability')}
          rows={modeRows}
        />

        <SummarySection
          title="Evaluación"
          onEdit={() => onEditStep('evaluation')}
          rows={[
            { label: 'Lenguaje', value: languageLabels[draft.language] },
            {
              label: 'Límites',
              value: `${draft.time_limit_seconds} s · ${draft.memory_limit_mb} MB`,
            },
          ]}
        />

        <SummarySection
          title="Casos de prueba"
          onEdit={() => onEditStep('tests')}
          rows={[{ label: 'Casos', value: casesSummary }]}
        />

        <SummarySection
          title="Participantes"
          onEdit={() => onEditStep('participants')}
          rows={[
            {
              label: 'Asignada a',
              value:
                groupNames.length > 0
                  ? groupNames.join(', ')
                  : 'Sin grupos asignados',
            },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-xs text-muted-foreground">{statusText}</p>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={onBack}
          >
            <ArrowLeft /> Anterior
          </Button>
          {mode === 'create' && onConfirm && (
            <Button type="button" disabled={busy} onClick={onConfirm}>
              Crear actividad
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
