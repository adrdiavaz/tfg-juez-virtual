import { useQueryClient } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { Ban } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { apiErrorCode } from '@/api/errors'
import {
  useExtendExamCloseActivitiesActivityIdExtendClosePost,
  useGetActivityActivitiesActivityIdGet,
  useListActivityGroupsActivitiesActivityIdGroupsGet,
  useUpdateActivityActivitiesActivityIdPatch,
} from '@/api/generated/activities/activities'
import type { ActivityUpdateIn } from '@/api/generated/model'
import { useListSubjectsSubjectsGet } from '@/api/generated/subjects/subjects'
import { useListTestCasesActivitiesActivityIdTestCasesGet } from '@/api/generated/test-cases/test-cases'
import {
  ActivityModeBadge,
  ActivityStatusBadge,
} from '@/components/activities/activity-badges'
import { ActivityStepper } from '@/components/activities/activity-stepper'
import { AvailabilityStepForm } from '@/components/activities/availability-step-form'
import { CollaboratorsStep } from '@/components/activities/collaborators-step'
import { EvaluationStepForm } from '@/components/activities/evaluation-step-form'
import { GeneralStepForm } from '@/components/activities/general-step-form'
import { ParticipantsStepForm } from '@/components/activities/participants-step-form'
import { ReviewStep } from '@/components/activities/review-step'
import { TestCasesStep } from '@/components/activities/test-cases-step'
import { LoadError } from '@/components/shared/load-error'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { Skeleton } from '@/components/ui/skeleton'
import { refreshActivities } from '@/services/activities'
import type { ActivityStep } from '@/types/activities'
import {
  fromDateTimeLocalValue,
  submissionsLabel,
  toDateTimeLocalValue,
} from '@/utils/activities'
import { publicCasesLabel } from '@/utils/test-cases'

const route = getRouteApi('/_app/teacher/activities/$activityId')

const COMPLETED_EDIT_STEPS = new Set<ActivityStep>([
  'general',
  'availability',
  'evaluation',
  'participants',
])

function updateErrorMessage(error: unknown): string {
  switch (apiErrorCode(error)) {
    case 'activity_has_submissions':
      return 'La actividad ya tiene entregas y este bloque no puede modificarse.'
    case 'exam_already_opened':
      return 'El examen ya se ha abierto; su configuración de disponibilidad y evaluación no se puede editar.'
    case 'exam_cannot_remove_group':
      return 'No puedes retirar grupos una vez abierto el examen.'
    case 'activity_retired':
      return 'La actividad está retirada y no admite cambios.'
    case 'activity_owner_required':
      return 'Solo un profesor de la asignatura puede realizar esta acción.'
    case 'subject_not_found':
      return 'No gestionas la asignatura seleccionada.'
    case 'group_not_found':
      return 'Alguno de los grupos seleccionados no pertenece a la asignatura.'
    case 'open_must_be_in_future':
      return 'La fecha de apertura del examen debe ser posterior a la hora actual.'
    default:
      return 'No se pudieron guardar los cambios. Inténtalo de nuevo.'
  }
}

export function EditActivityView() {
  const activityId = Number(route.useParams().activityId)
  const { step = 'general' } = route.useSearch()
  const navigate = route.useNavigate()
  const [isDirty, setIsDirty] = useState(false)
  const [pendingStep, setPendingStep] = useState<ActivityStep | null>(null)
  const applyStep = (next: ActivityStep) => {
    setIsDirty(false)
    navigate({
      search: next === 'general' ? {} : { step: next },
      replace: true,
    })
  }
  const setStep = (next: ActivityStep) => {
    if (next === step) return
    if (isDirty) {
      setPendingStep(next)
      return
    }
    applyStep(next)
  }

  const queryClient = useQueryClient()
  const activityQuery = useGetActivityActivitiesActivityIdGet(activityId)
  const activity = activityQuery.data
  const subjects = useListSubjectsSubjectsGet().data ?? []
  const groups =
    useListActivityGroupsActivitiesActivityIdGroupsGet(activityId).data ?? []
  const testCases =
    useListTestCasesActivitiesActivityIdTestCasesGet(activityId).data ?? []

  const update = useUpdateActivityActivitiesActivityIdPatch({
    mutation: {
      onSuccess: () => {
        refreshActivities(queryClient)
        toast.success('Cambios guardados.')
      },
      onError: (error) => toast.error(updateErrorMessage(error)),
    },
  })

  const extendClose = useExtendExamCloseActivitiesActivityIdExtendClosePost({
    mutation: {
      onSuccess: () => {
        refreshActivities(queryClient)
        toast.success('Cierre del examen ampliado.')
      },
    },
  })

  const saveBlock = (data: ActivityUpdateIn) =>
    update.mutate({ activityId, data })

  if (activityQuery.isError) {
    const notFound = apiErrorCode(activityQuery.error) === 'activity_not_found'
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
          </BreadcrumbList>
        </Breadcrumb>
        {notFound ? (
          <p className="py-6 text-sm text-muted-foreground">
            No existe esta actividad o no tienes permisos para gestionarla.
          </p>
        ) : (
          <LoadError
            message="No se pudo cargar la actividad."
            onRetry={() => activityQuery.refetch()}
          />
        )}
      </div>
    )
  }

  if (activityQuery.isPending || !activity) {
    return (
      <div
        className="flex flex-col gap-6"
        role="status"
        aria-label="Cargando actividad"
      >
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  const hasSubmissions = activity.submission_count > 0
  const isRetired = activity.status === 'retired'
  const isExamOpened =
    activity.mode === 'exam' &&
    (activity.status === 'open' || activity.status === 'closed')
  const isExamOpenNow = activity.mode === 'exam' && activity.status === 'open'
  const statusText = hasSubmissions
    ? `${activity.title} tiene ${submissionsLabel(activity.submission_count)}`
    : 'Cada bloque se guarda por separado'

  const subjectList = subjects.some((s) => s.id === activity.subject.id)
    ? subjects
    : [
        {
          ...activity.subject,
          teachers: [],
          group_count: 0,
          student_count: 0,
        },
        ...subjects,
      ]

  const formKey = `${activity.id}-${activity.updated_at}`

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
            <BreadcrumbLink
              render={
                <Link
                  to="/teacher/activities/$activityId"
                  params={{ activityId: String(activity.id) }}
                />
              }
            >
              {activity.title}
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Editar</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <ActivityModeBadge mode={activity.mode} />
          <ActivityStatusBadge status={activity.status} />
        </div>
        <h1 className="text-title font-bold">{activity.title}</h1>
        <p className="text-sm text-muted-foreground">
          {isRetired
            ? 'Esta actividad está retirada: ya no admite entregas ni modificaciones.'
            : 'Cada bloque se guarda por separado.'}
        </p>
      </div>

      {isRetired && (
        <Alert>
          <Ban />
          <AlertDescription>
            Actividad retirada con {submissionsLabel(activity.submission_count)}
            . Sus datos se conservan en modo de solo lectura.
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col gap-8 md:flex-row">
        <ActivityStepper
          current={step}
          completed={
            testCases.length > 0
              ? new Set([...COMPLETED_EDIT_STEPS, 'tests'])
              : COMPLETED_EDIT_STEPS
          }
          canNavigate={() => true}
          onSelect={setStep}
        />

        <div className="min-w-0 flex-1 max-w-3xl">
          {step === 'general' && (
            <GeneralStepForm
              key={`general-${formKey}`}
              subjects={subjectList}
              defaultValues={{
                subject_id: activity.subject.id,
                title: activity.title,
                statement: activity.statement,
              }}
              mode="edit"
              lockedBySubmissions={hasSubmissions}
              lockedByRole={activity.my_role !== 'owner'}
              lockedByExam={isExamOpened}
              hasAssignedGroups={activity.groups.length > 0}
              readOnly={isRetired}
              busy={update.isPending}
              statusText={statusText}
              onDirtyChange={setIsDirty}
              onSubmit={(values) => {
                const subjectChanged = values.subject_id !== activity.subject.id
                saveBlock({
                  title: values.title,
                  statement: values.statement,
                  ...(subjectChanged ? { subject_id: values.subject_id } : {}),
                })
              }}
            />
          )}

          {step === 'availability' && (
            <AvailabilityStepForm
              key={`availability-${formKey}`}
              defaultValues={{
                mode: activity.mode,
                modality: activity.modality,
                opens_at: toDateTimeLocalValue(activity.opens_at),
                closes_at: toDateTimeLocalValue(activity.closes_at),
              }}
              mode="edit"
              hasSubmissions={hasSubmissions}
              isExamOpened={isExamOpened}
              isExamOpenNow={isExamOpenNow}
              currentClosesAt={activity.closes_at}
              readOnly={isRetired}
              busy={update.isPending || extendClose.isPending}
              statusText={statusText}
              onDirtyChange={setIsDirty}
              onBack={() => setStep('general')}
              onNextWhenLocked={() => setStep('evaluation')}
              onSubmit={(values) =>
                saveBlock({
                  ...(hasSubmissions || isExamOpened
                    ? {}
                    : { mode: values.mode, modality: values.modality }),
                  ...(isExamOpened
                    ? {}
                    : values.mode === 'exam'
                      ? {
                          opens_at: fromDateTimeLocalValue(values.opens_at),
                          closes_at: fromDateTimeLocalValue(values.closes_at),
                        }
                      : { opens_at: null, closes_at: null }),
                })
              }
              onExtendClose={async (closesAtLocal) => {
                try {
                  await extendClose.mutateAsync({
                    activityId,
                    data: { closes_at: fromDateTimeLocalValue(closesAtLocal) },
                  })
                } catch (err) {
                  const code = apiErrorCode(err)
                  if (code === 'close_not_after_current') {
                    throw new Error('Debe ser posterior al cierre vigente.')
                  }
                  if (code === 'exam_not_open') {
                    throw new Error('El examen ya ha finalizado.')
                  }
                  throw new Error('No se pudo ampliar el cierre.')
                }
              }}
            />
          )}

          {step === 'evaluation' && (
            <EvaluationStepForm
              key={`evaluation-${formKey}`}
              defaultValues={{
                language: activity.language,
                time_limit_seconds: activity.time_limit_seconds,
                memory_limit_mb: activity.memory_limit_mb,
              }}
              mode="edit"
              lockedBySubmissions={hasSubmissions}
              lockedByExam={isExamOpened}
              readOnly={isRetired}
              busy={update.isPending}
              statusText={statusText}
              onDirtyChange={setIsDirty}
              onBack={() => setStep('availability')}
              onNextWhenLocked={() => setStep('tests')}
              onSubmit={(values) => saveBlock(values)}
            />
          )}

          {step === 'tests' && (
            <TestCasesStep
              activityId={activity.id}
              language={activity.language}
              readOnly={isRetired || hasSubmissions || isExamOpened}
              canValidate={!isRetired && !hasSubmissions}
              lockedNotice={
                isRetired
                  ? null
                  : hasSubmissions
                    ? 'Los casos no se pueden modificar porque la actividad ya tiene entregas.'
                    : isExamOpened
                      ? 'Los casos no se pueden modificar porque el examen ya se ha abierto.'
                      : null
              }
              statusText={
                hasSubmissions
                  ? statusText
                  : `${activity.title} no tiene entregas`
              }
              onDirtyChange={setIsDirty}
              onBack={() => setStep('evaluation')}
              onNext={() => setStep('participants')}
            />
          )}

          {step === 'participants' && (
            <ParticipantsStepForm
              key={`participants-${formKey}`}
              subjectId={activity.subject.id}
              groups={groups}
              defaultGroupIds={activity.groups.map((g) => g.id)}
              mode="edit"
              isExamOpened={isExamOpened}
              canCreateGroups={activity.my_role === 'owner'}
              lockedGroupIds={activity.groups.map((g) => g.id)}
              readOnly={isRetired}
              busy={update.isPending}
              statusText={statusText}
              onDirtyChange={setIsDirty}
              onBack={() => setStep('tests')}
              onSubmit={(groupIds) => saveBlock({ group_ids: groupIds })}
            />
          )}

          {step === 'review' && (
            <ReviewStep
              draft={{
                subject_id: activity.subject.id,
                title: activity.title,
                statement: activity.statement,
                mode: activity.mode,
                modality: activity.modality,
                opens_at: activity.opens_at ?? '',
                closes_at: activity.closes_at ?? '',
                language: activity.language,
                time_limit_seconds: activity.time_limit_seconds,
                memory_limit_mb: activity.memory_limit_mb,
                group_ids: activity.groups.map((g) => g.id),
              }}
              subjectName={activity.subject.name}
              groupNames={activity.groups.map((g) => g.name)}
              casesSummary={
                testCases.length > 0
                  ? `${testCases.length}, ${publicCasesLabel(testCases)}`
                  : 'Sin casos de prueba'
              }
              mode="edit"
              statusText={statusText}
              onEditStep={setStep}
              onBack={() => setStep('participants')}
            />
          )}

          {step === 'collaborators' && (
            <CollaboratorsStep
              activityId={activity.id}
              canManage={activity.my_role === 'owner'}
              isRetired={isRetired}
            />
          )}
        </div>
      </div>

      <AlertDialog
        open={pendingStep !== null}
        onOpenChange={(open) => !open && setPendingStep(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cambios sin guardar</AlertDialogTitle>
            <AlertDialogDescription>
              Has modificado este bloque pero aún no lo has guardado. Si cambias
              de paso se perderán los cambios sin guardar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Seguir editando</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const next = pendingStep
                setPendingStep(null)
                if (next) applyStep(next)
              }}
            >
              Descartar cambios
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
