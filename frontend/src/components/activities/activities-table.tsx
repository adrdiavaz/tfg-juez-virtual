import { Link } from '@tanstack/react-router'
import { Pencil, Trash2 } from 'lucide-react'
import type { ActivitySummary } from '@/api/generated/model'
import {
  ActivityModeBadge,
  ActivityStatusBadge,
} from '@/components/activities/activity-badges'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { languageLabels, roleLabels } from '@/constants/activities'
import { formatGroupsSummary } from '@/utils/activities'

type Props = {
  activities: ActivitySummary[]
  busy: boolean
  onDelete: (activity: ActivitySummary) => void
}

export function ActivitiesTable({ activities, busy, onDelete }: Props) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Actividad</TableHead>
          <TableHead>Modo</TableHead>
          <TableHead>Estado</TableHead>
          <TableHead>Lenguaje</TableHead>
          <TableHead>Mi papel</TableHead>
          <TableHead>
            <span className="sr-only">Acciones</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {activities.map((activity) => {
          const canDelete =
            activity.my_role === 'owner' && activity.status !== 'retired'
          return (
            <TableRow key={activity.id}>
              <TableCell>
                <div className="leading-tight">
                  <Link
                    to="/teacher/activities/$activityId"
                    params={{ activityId: String(activity.id) }}
                    className="font-medium hover:text-primary hover:underline"
                  >
                    {activity.title}
                  </Link>
                  <div className="text-xs text-muted-foreground">
                    {activity.subject.name}
                    {activity.groups.length > 0
                      ? ` · ${formatGroupsSummary(activity.groups)}`
                      : ''}
                  </div>
                </div>
              </TableCell>
              <TableCell>
                <ActivityModeBadge mode={activity.mode} />
              </TableCell>
              <TableCell>
                <ActivityStatusBadge status={activity.status} />
              </TableCell>
              <TableCell>{languageLabels[activity.language]}</TableCell>
              <TableCell className="text-muted-foreground">
                {roleLabels[activity.my_role]}
              </TableCell>
              <TableCell className="pr-0">
                <div className="flex justify-end gap-1">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={busy}
                    aria-label={`Editar ${activity.title}`}
                    render={
                      <Link
                        to="/teacher/activities/$activityId"
                        params={{ activityId: String(activity.id) }}
                      />
                    }
                  >
                    <Pencil />
                  </Button>
                  {canDelete && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      disabled={busy}
                      className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                      aria-label={`Eliminar ${activity.title}`}
                      onClick={() => onDelete(activity)}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
