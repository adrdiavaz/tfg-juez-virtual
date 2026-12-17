import { Link } from '@tanstack/react-router'
import { ClipboardList, Plus } from 'lucide-react'
import { useListActivitiesActivitiesGet } from '@/api/generated/activities/activities'
import {
  ActivityModeBadge,
  ActivityStatusBadge,
} from '@/components/activities/activity-badges'
import { LoadError } from '@/components/shared/load-error'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { roleLabels } from '@/constants/activities'
import { formatActivitySchedule } from '@/utils/activities'

export function TeacherPanelView() {
  const query = useListActivitiesActivitiesGet({ page: 1, page_size: 20 })
  const activities = query.data?.items ?? []
  const total = query.data?.total ?? 0

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-title font-bold">Panel</h1>
        {activities.length > 0 && (
          <Button render={<Link to="/teacher/activities/new" />}>
            <Plus /> Nueva actividad
          </Button>
        )}
      </div>

      {query.isError ? (
        <LoadError
          message="No se pudo cargar el panel de actividades."
          onRetry={() => query.refetch()}
        />
      ) : query.isPending ? (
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
              <ClipboardList />
            </EmptyMedia>
            <EmptyTitle>Todavía no tienes actividades</EmptyTitle>
            <EmptyDescription>
              Crea tu primera actividad de programación para configurarla y
              asignarla.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button render={<Link to="/teacher/activities/new" />}>
              Crear actividad
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="space-y-3">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Actividad</TableHead>
                <TableHead>Mi papel</TableHead>
                <TableHead>Modo</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Fechas</TableHead>
                <TableHead>
                  <span className="sr-only">Gestionar</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {activities.map((activity) => (
                <TableRow key={activity.id}>
                  <TableCell>
                    <div className="leading-tight">
                      <div className="font-medium">{activity.title}</div>
                      <div className="text-xs text-muted-foreground">
                        {activity.subject.name}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {roleLabels[activity.my_role]}
                  </TableCell>
                  <TableCell>
                    <ActivityModeBadge mode={activity.mode} />
                  </TableCell>
                  <TableCell>
                    <ActivityStatusBadge status={activity.status} />
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatActivitySchedule(activity)}
                  </TableCell>
                  <TableCell className="pr-0 text-right">
                    <Link
                      to="/teacher/activities/$activityId"
                      params={{ activityId: String(activity.id) }}
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      Gestionar
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {total > activities.length && (
            <div className="flex justify-end">
              <Link
                to="/teacher/activities"
                className="text-xs font-medium text-primary hover:underline"
              >
                Ver todas las actividades ({total})
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
