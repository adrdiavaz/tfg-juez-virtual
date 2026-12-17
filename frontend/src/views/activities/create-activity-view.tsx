import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { toast } from 'sonner'
import { apiErrorCode } from '@/api/errors'
import { useCreateActivityActivitiesPost } from '@/api/generated/activities/activities'
import { useListGroupsGroupsGet } from '@/api/generated/groups/groups'
import { useListSubjectsSubjectsGet } from '@/api/generated/subjects/subjects'
import { ActivityStepper } from '@/components/activities/activity-stepper'
import { AvailabilityStepForm } from '@/components/activities/availability-step-form'
import { EvaluationStepForm } from '@/components/activities/evaluation-step-form'
import { GeneralStepForm } from '@/components/activities/general-step-form'
import { ParticipantsStepForm } from '@/components/activities/participants-step-form'
import { PlaceholderStep } from '@/components/activities/placeholder-step'
import { ReviewStep } from '@/components/activities/review-step'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { ACTIVITY_STEPS } from '@/constants/activities'
import { refreshActivities } from '@/services/activities'
import {
  INITIAL_ACTIVITY_DRAFT,
  type ActivityDraft,
  type ActivityStep,
} from '@/types/activities'
import { fromDateTimeLocalValue } from '@/utils/activities'

export function CreateActivityView() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [step, setStep] = useState<ActivityStep>('general')
  const [furthestIndex, setFurthestIndex] = useState(0)
  const [completed, setCompleted] = useState<Set<ActivityStep>>(new Set())
  const [draft, setDraft] = useState<ActivityDraft>(INITIAL_ACTIVITY_DRAFT)

  const subjects = useListSubjectsSubjectsGet().data ?? []
  const subjectId = draft.subject_id ?? subjects[0]?.id ?? null
  const groupsQuery = useListGroupsGroupsGet(
    subjectId ? { subject_id: subjectId } : undefined,
    { query: { enabled: subjectId !== null } },
  )
  const groups = groupsQuery.data ?? []

  const create = useCreateActivityActivitiesPost({
    mutation: {
      onSuccess: (created) => {
        refreshActivities(queryClient)
        toast.success(`Actividad ${created.title} creada.`)
        navigate({
          to: '/teacher/activities/$activityId',
          params: { activityId: String(created.id) },
        })
      },
      onError: (error) => {
        if (apiErrorCode(error) === 'open_must_be_in_future') {
          toast.error(
            'La fecha de apertura del examen debe ser posterior a la hora actual.',
          )
          setStep('availability')
          return
        }
        toast.error(
          'No se pudo crear la actividad. Revisa los datos e inténtalo de nuevo.',
        )
      },
    },
  })

  const markDoneAndGo = (done: ActivityStep, next: ActivityStep) => {
    setCompleted((prev) => new Set(prev).add(done))
    const nextIdx = ACTIVITY_STEPS.findIndex((s) => s.id === next)
    if (nextIdx > furthestIndex) setFurthestIndex(nextIdx)
    setStep(next)
  }

  const canNavigate = (target: ActivityStep) => {
    if (target === 'collaborators') return false
    const idx = ACTIVITY_STEPS.findIndex((s) => s.id === target)
    return idx >= 0 && idx <= furthestIndex
  }

  const selectedSubject = subjects.find((s) => s.id === subjectId)
  const selectedGroupNames = groups
    .filter((g) => draft.group_ids.includes(g.id))
    .map((g) => g.name)

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link to="/teacher" />}>
              Panel
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link to="/teacher/activities" />}>
              Actividades
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Nueva actividad</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <h1 className="text-title font-bold">Nueva actividad</h1>

      <div className="flex flex-col gap-8 md:flex-row">
        <ActivityStepper
          current={step}
          completed={completed}
          canNavigate={canNavigate}
          onSelect={setStep}
        />

        <div className="min-w-0 flex-1 max-w-3xl">
          {step === 'general' && (
            <GeneralStepForm
              subjects={subjects}
              defaultValues={{
                subject_id: subjectId,
                title: draft.title,
                statement: draft.statement,
              }}
              mode="create"
              isSaved={completed.has('general')}
              statusText="Sin guardar"
              onSubmit={(values) => {
                setDraft((prev) => ({
                  ...prev,
                  subject_id: values.subject_id,
                  title: values.title,
                  statement: values.statement,
                  group_ids:
                    prev.subject_id !== null &&
                    prev.subject_id !== values.subject_id
                      ? []
                      : prev.group_ids,
                }))
                markDoneAndGo('general', 'availability')
              }}
            />
          )}

          {step === 'availability' && (
            <AvailabilityStepForm
              defaultValues={{
                mode: draft.mode,
                modality: draft.modality,
                opens_at: draft.opens_at,
                closes_at: draft.closes_at,
              }}
              mode="create"
              isSaved={completed.has('availability')}
              statusText="Sin guardar"
              onBack={() => setStep('general')}
              onSubmit={(values) => {
                setDraft((prev) => ({
                  ...prev,
                  mode: values.mode,
                  modality: values.modality,
                  opens_at: values.mode === 'exam' ? values.opens_at : '',
                  closes_at: values.mode === 'exam' ? values.closes_at : '',
                }))
                markDoneAndGo('availability', 'evaluation')
              }}
            />
          )}

          {step === 'evaluation' && (
            <EvaluationStepForm
              defaultValues={{
                language: draft.language,
                time_limit_seconds: draft.time_limit_seconds,
                memory_limit_mb: draft.memory_limit_mb,
              }}
              mode="create"
              isSaved={completed.has('evaluation')}
              statusText="Sin guardar"
              onBack={() => setStep('availability')}
              onSubmit={(values) => {
                setDraft((prev) => ({
                  ...prev,
                  language: values.language,
                  time_limit_seconds: values.time_limit_seconds,
                  memory_limit_mb: values.memory_limit_mb,
                }))
                markDoneAndGo('evaluation', 'tests')
              }}
            />
          )}

          {step === 'tests' && (
            <PlaceholderStep
              title="Casos de prueba"
              description="Entrada, salida esperada y visibilidad pública o privada de las pruebas."
              notice="La gestión e importación de casos de prueba estará disponible tras crear la actividad cuando se incorpore en el siguiente sprint."
              statusText="Sin guardar"
              onBack={() => setStep('evaluation')}
              onNext={() => markDoneAndGo('tests', 'participants')}
            />
          )}

          {step === 'participants' && (
            <ParticipantsStepForm
              key={subjectId ?? 'none'}
              subjectId={subjectId}
              groups={groups}
              defaultGroupIds={draft.group_ids}
              mode="create"
              isSaved={completed.has('participants')}
              statusText="Sin guardar"
              onBack={() => setStep('tests')}
              onSubmit={(groupIds) => {
                setDraft((prev) => ({ ...prev, group_ids: groupIds }))
                markDoneAndGo('participants', 'review')
              }}
            />
          )}

          {step === 'review' && (
            <ReviewStep
              draft={{
                ...draft,
                opens_at:
                  draft.mode === 'exam' && draft.opens_at
                    ? fromDateTimeLocalValue(draft.opens_at)
                    : '',
                closes_at:
                  draft.mode === 'exam' && draft.closes_at
                    ? fromDateTimeLocalValue(draft.closes_at)
                    : '',
              }}
              subjectName={selectedSubject?.name ?? ''}
              groupNames={selectedGroupNames}
              mode="create"
              busy={create.isPending}
              statusText="Sin guardar"
              onEditStep={setStep}
              onBack={() => setStep('participants')}
              onConfirm={() => {
                if (!subjectId) {
                  setStep('general')
                  return
                }
                create.mutate({
                  data: {
                    title: draft.title,
                    statement: draft.statement,
                    subject_id: subjectId,
                    group_ids: draft.group_ids,
                    mode: draft.mode,
                    modality: draft.modality,
                    language: draft.language,
                    time_limit_seconds: draft.time_limit_seconds,
                    memory_limit_mb: draft.memory_limit_mb,
                    opens_at:
                      draft.mode === 'exam' && draft.opens_at
                        ? fromDateTimeLocalValue(draft.opens_at)
                        : null,
                    closes_at:
                      draft.mode === 'exam' && draft.closes_at
                        ? fromDateTimeLocalValue(draft.closes_at)
                        : null,
                  },
                })
              }}
            />
          )}

          {step === 'collaborators' && (
            <PlaceholderStep
              title="Colaboradores docentes"
              description="Profesores adicionales con acceso a esta actividad."
              notice="Los profesores de la asignatura seleccionada ya tienen control sobre la actividad. Podrás invitar a colaboradores externos una vez creada cuando se incorpore la gestión de colaboradores."
              statusText="Sin guardar"
              onBack={() => setStep('general')}
            />
          )}
        </div>
      </div>
    </div>
  )
}
