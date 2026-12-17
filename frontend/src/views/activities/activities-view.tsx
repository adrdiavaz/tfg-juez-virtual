import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { ClipboardList, Plus, Search } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { apiErrorCode } from '@/api/errors'
import {
  useDeleteActivityActivitiesActivityIdDelete,
  useListActivitiesActivitiesGet,
} from '@/api/generated/activities/activities'
import type {
  ActivityMode,
  ActivityStatus,
  ActivitySummary,
} from '@/api/generated/model'
import { useListGroupsGroupsGet } from '@/api/generated/groups/groups'
import { useListSubjectsSubjectsGet } from '@/api/generated/subjects/subjects'
import { ActivitiesTable } from '@/components/activities/activities-table'
import { DeleteActivityDialog } from '@/components/activities/delete-activity-dialog'
import { LoadError } from '@/components/shared/load-error'
import { TablePagination } from '@/components/shared/table-pagination'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { modeFilterLabels, statusFilterLabels } from '@/constants/activities'
import { PAGE_SIZE } from '@/constants/shared'
import { useSearchText } from '@/hooks/use-search-text'
import { refreshActivities } from '@/services/activities'

const route = getRouteApi('/_app/teacher/activities/')

export function ActivitiesView() {
  const queryClient = useQueryClient()
  const {
    page = 1,
    q = '',
    mode = 'all',
    status = 'all',
    subject,
    group,
  } = route.useSearch()
  const navigate = route.useNavigate()
  const update = useCallback(
    (patch: Partial<ReturnType<typeof route.useSearch>>, replace = false) =>
      navigate({ search: (prev) => ({ ...prev, ...patch }), replace }),
    [navigate],
  )
  const [search, setSearch] = useSearchText(q, (value) =>
    update({ q: value || undefined, page: undefined }, true),
  )

  const subjects = useListSubjectsSubjectsGet().data ?? []
  const subjectLabels: Record<string, string> = {
    all: 'Todas las asignaturas',
    ...Object.fromEntries(subjects.map((s) => [String(s.id), s.name])),
  }
  const groups =
    useListGroupsGroupsGet(
      subject !== undefined ? { subject_id: subject } : undefined,
      { query: { enabled: subject !== undefined } },
    ).data ?? []
  const groupLabels: Record<string, string> = {
    all: 'Todos los grupos',
    ...Object.fromEntries(groups.map((g) => [String(g.id), g.name])),
  }

  const activitiesQuery = useListActivitiesActivitiesGet(
    {
      page,
      page_size: PAGE_SIZE,
      search: q || undefined,
      mode: mode === 'all' ? undefined : mode,
      status: status === 'all' ? undefined : status,
      subject_id: subject,
      group_id: subject !== undefined ? group : undefined,
    },
    { query: { placeholderData: keepPreviousData } },
  )
  const activities = activitiesQuery.data?.items ?? []
  const total = activitiesQuery.data?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  useEffect(() => {
    if (
      activitiesQuery.data &&
      !activitiesQuery.isPlaceholderData &&
      page > pageCount
    ) {
      update({ page: pageCount === 1 ? undefined : pageCount }, true)
    }
  }, [
    activitiesQuery.data,
    activitiesQuery.isPlaceholderData,
    page,
    pageCount,
    update,
  ])

  const hasFilters =
    q !== '' ||
    mode !== 'all' ||
    status !== 'all' ||
    subject !== undefined ||
    (subject !== undefined && group !== undefined)
  const [deleting, setDeleting] = useState<ActivitySummary | null>(null)

  const remove = useDeleteActivityActivitiesActivityIdDelete({
    mutation: {
      onSuccess: (result) => {
        const title = deleting?.title ?? ''
        setDeleting(null)
        refreshActivities(queryClient)
        toast.success(
          result.outcome === 'retired'
            ? `Actividad ${title} retirada. Se conservan sus entregas y resultados.`
            : `Actividad ${title} eliminada.`,
        )
      },
      onError: (error) => {
        const code = apiErrorCode(error)
        setDeleting(null)
        if (code === 'activity_owner_required') {
          toast.error(
            'Solo un profesor de la asignatura puede eliminar la actividad.',
          )
        } else if (code === 'activity_already_retired') {
          toast.error('La actividad ya estaba retirada.')
          refreshActivities(queryClient)
        } else {
          toast.error('No se pudo completar la acción. Inténtalo de nuevo.')
        }
      },
    },
  })

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-title font-bold">Actividades</h1>
        <Button render={<Link to="/teacher/activities/new" />}>
          <Plus /> Nueva actividad
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative w-full max-w-[320px]">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por título"
            aria-label="Buscar actividad"
            className="pl-9"
          />
        </div>
        <Select
          value={mode}
          items={modeFilterLabels}
          onValueChange={(value) =>
            update({
              mode: value === 'all' ? undefined : (value as ActivityMode),
              page: undefined,
            })
          }
        >
          <SelectTrigger
            aria-label="Filtrar por modo"
            className="h-[39px] w-[180px] bg-card"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(modeFilterLabels).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={status}
          items={statusFilterLabels}
          onValueChange={(value) =>
            update({
              status: value === 'all' ? undefined : (value as ActivityStatus),
              page: undefined,
            })
          }
        >
          <SelectTrigger
            aria-label="Filtrar por estado"
            className="h-[39px] w-[190px] bg-card"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(statusFilterLabels).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {subjects.length > 0 && (
          <Select
            value={subject === undefined ? 'all' : String(subject)}
            items={subjectLabels}
            onValueChange={(value) =>
              update({
                subject: value === 'all' ? undefined : Number(value),
                group: undefined,
                page: undefined,
              })
            }
          >
            <SelectTrigger
              aria-label="Filtrar por asignatura"
              className="h-[39px] w-[220px] bg-card"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(subjectLabels).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {subject !== undefined && (
          <Select
            value={group === undefined ? 'all' : String(group)}
            items={groupLabels}
            onValueChange={(value) =>
              update({
                group: value === 'all' ? undefined : Number(value),
                page: undefined,
              })
            }
          >
            <SelectTrigger
              aria-label="Filtrar por grupo"
              className="h-[39px] w-[200px] bg-card"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(groupLabels).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {activitiesQuery.isError ? (
        <LoadError
          message="No se pudo cargar el listado de actividades."
          onRetry={() => activitiesQuery.refetch()}
        />
      ) : (
        <div
          aria-busy={activitiesQuery.isPlaceholderData}
          className="transition-opacity aria-busy:opacity-60"
        >
          {activitiesQuery.isPending ? (
            <div
              className="flex flex-col gap-4 p-5"
              role="status"
              aria-label="Cargando actividades"
            >
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : activities.length === 0 ? (
            <Empty className="py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  {hasFilters ? <Search /> : <ClipboardList />}
                </EmptyMedia>
                <EmptyTitle>
                  {hasFilters
                    ? 'Ninguna actividad coincide con la búsqueda'
                    : 'Todavía no tienes actividades'}
                </EmptyTitle>
                <EmptyDescription>
                  {hasFilters
                    ? 'Prueba con otro título o cambia los filtros seleccionados.'
                    : 'Crea tu primera actividad de programación para configurarla y asignarla.'}
                </EmptyDescription>
              </EmptyHeader>
              {!hasFilters && (
                <EmptyContent>
                  <Button render={<Link to="/teacher/activities/new" />}>
                    Crear actividad
                  </Button>
                </EmptyContent>
              )}
            </Empty>
          ) : (
            <>
              <ActivitiesTable
                activities={activities}
                busy={remove.isPending}
                onDelete={setDeleting}
              />
              <TablePagination
                page={page}
                pageSize={PAGE_SIZE}
                total={total}
                onPageChange={(next) =>
                  update({ page: next === 1 ? undefined : next })
                }
              />
            </>
          )}
        </div>
      )}

      <DeleteActivityDialog
        activity={deleting}
        busy={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={(activity) => remove.mutate({ activityId: activity.id })}
      />
    </div>
  )
}
