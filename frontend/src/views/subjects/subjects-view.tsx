import { useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { BookOpen, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { apiErrorCode } from '@/api/errors'
import type { SubjectOut } from '@/api/generated/model'
import {
  useDeleteSubjectSubjectsSubjectIdDelete,
  useListSubjectsSubjectsGet,
} from '@/api/generated/subjects/subjects'
import { LoadError } from '@/components/shared/load-error'
import { RowActions } from '@/components/shared/row-actions'
import { SubjectDialog } from '@/components/subjects/subject-dialog'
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
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { refreshRoster } from '@/services/roster'
import { countLabel } from '@/utils/labels'

export function SubjectsView() {
  const queryClient = useQueryClient()
  const query = useListSubjectsSubjectsGet()
  const subjects = query.data ?? []
  const [creating, setCreating] = useState(false)
  const [renaming, setRenaming] = useState<SubjectOut | null>(null)
  const [deleting, setDeleting] = useState<SubjectOut | null>(null)
  const remove = useDeleteSubjectSubjectsSubjectIdDelete({
    mutation: {
      onSuccess: () => {
        toast.success(`Asignatura ${deleting?.name} eliminada.`)
        setDeleting(null)
        refreshRoster(queryClient)
      },
      onError: (error) => {
        if (apiErrorCode(error) === 'subject_has_activities') {
          setDeleting(null)
          toast.error(
            'No se puede eliminar la asignatura porque tiene actividades asociadas.',
          )
          return
        }
        toast.error('No se pudo eliminar la asignatura. Inténtalo de nuevo.')
      },
    },
  })

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-title font-bold">Asignaturas</h1>
        <Button onClick={() => setCreating(true)}>
          <Plus /> Crear asignatura
        </Button>
      </div>

      {query.isError ? (
        <LoadError
          message="No se pudo cargar el listado de asignaturas."
          onRetry={() => query.refetch()}
        />
      ) : query.isPending ? (
        <div
          className="flex flex-col gap-4 p-5"
          role="status"
          aria-label="Cargando asignaturas"
        >
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : subjects.length === 0 ? (
        <Empty className="py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BookOpen />
            </EmptyMedia>
            <EmptyTitle>Todavía no gestionas asignaturas</EmptyTitle>
            <EmptyDescription>
              Crea una asignatura para organizar sus grupos, por ejemplo el de
              mañana y el de tarde.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="flex flex-wrap gap-4">
          {subjects.map((subject) => (
            <li
              key={subject.id}
              className="relative flex min-h-24 w-[280px] flex-col justify-between gap-3 rounded-lg border bg-card p-4 transition-colors focus-within:ring-3 focus-within:ring-ring/50 hover:bg-muted"
            >
              <Link
                to="/teacher/subjects/$subjectId"
                params={{ subjectId: String(subject.id) }}
                className="pr-10 font-semibold outline-none after:absolute after:inset-0"
              >
                {subject.name}
              </Link>
              <p className="text-xs text-muted-foreground">
                {countLabel(subject.group_count, 'grupo', 'grupos')} ·{' '}
                {countLabel(subject.student_count, 'alumno', 'alumnos')} ·{' '}
                {countLabel(subject.teachers.length, 'profesor', 'profesores')}
              </p>
              <div className="absolute top-3 right-3 z-10">
                <RowActions
                  name={subject.name}
                  busy={remove.isPending}
                  onEdit={() => setRenaming(subject)}
                  actions={[
                    {
                      label: 'Eliminar',
                      icon: Trash2,
                      destructive: true,
                      onSelect: () => setDeleting(subject),
                    },
                  ]}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      {(creating || renaming) && (
        <SubjectDialog
          subject={renaming ?? undefined}
          onClose={() => {
            setCreating(false)
            setRenaming(null)
          }}
          onCreated={(subject) => {
            toast.success(
              renaming
                ? `Asignatura renombrada a ${subject.name}.`
                : `Asignatura ${subject.name} creada.`,
            )
            setCreating(false)
            setRenaming(null)
            refreshRoster(queryClient)
          }}
        />
      )}

      <AlertDialog
        open={!!deleting}
        onOpenChange={(open) => !open && !remove.isPending && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar {deleting?.name}</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminarán también sus {deleting?.group_count} grupos y su
              composición para todos los profesores de la asignatura. Los
              alumnos y sus entregas se conservan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={() =>
                deleting && remove.mutate({ subjectId: deleting.id })
              }
            >
              Eliminar asignatura
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
