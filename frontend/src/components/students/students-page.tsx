import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import {
  CircleAlert,
  FileUp,
  GraduationCap,
  Mail,
  Search,
  Send,
  UserPlus,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import type {
  AccountStatus,
  StudentOut,
  StudentRegistered,
} from '@/api/generated/model'
import { useListGroupsGroupsGet } from '@/api/generated/groups/groups'
import {
  getListStudentsStudentsGetQueryKey,
  useListStudentsStudentsGet,
  useResendInvitationStudentsStudentIdInvitationPost,
} from '@/api/generated/students/students'
import { TablePagination } from '@/components/shared/table-pagination'
import { RosterHeader } from '@/components/students/roster-header'
import { StudentDialog } from '@/components/students/student-dialog'
import { StudentsTable } from '@/components/students/students-table'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Empty,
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
import { useSearchText } from '@/hooks/use-search-text'
import { apiErrorCode, statusUi } from '@/lib/accounts'
import { groupLabel } from '@/lib/groups'

const PAGE_SIZE = 10

type StatusFilter = 'all' | AccountStatus

const filterLabels: Record<StatusFilter, string> = {
  all: 'Todos los estados',
  active: statusUi.active.label,
  pending: statusUi.pending.label,
  disabled: statusUi.disabled.label,
}

const route = getRouteApi('/_app/teacher/students/')

export function StudentsPage() {
  const queryClient = useQueryClient()
  const { page = 1, q = '', status = 'all', group } = route.useSearch()
  const navigate = route.useNavigate()
  const update = useCallback(
    (patch: Partial<ReturnType<typeof route.useSearch>>, replace = false) =>
      navigate({ search: (prev) => ({ ...prev, ...patch }), replace }),
    [navigate],
  )
  const [search, setSearch] = useSearchText(q, (value) =>
    update({ q: value || undefined, page: undefined }, true),
  )
  const groups = useListGroupsGroupsGet().data ?? []
  const groupLabels: Record<string, string> = {
    all: 'Grupo: todos',
    ...Object.fromEntries(groups.map((g) => [String(g.id), groupLabel(g)])),
  }

  const studentsQuery = useListStudentsStudentsGet(
    {
      page,
      page_size: PAGE_SIZE,
      search: q || undefined,
      status: status === 'all' ? undefined : status,
      group_id: group,
    },
    { query: { placeholderData: keepPreviousData } },
  )
  const students = studentsQuery.data?.items ?? []
  const total = studentsQuery.data?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  useEffect(() => {
    if (
      studentsQuery.data &&
      !studentsQuery.isPlaceholderData &&
      page > pageCount
    ) {
      update({ page: pageCount === 1 ? undefined : pageCount }, true)
    }
  }, [
    studentsQuery.data,
    studentsQuery.isPlaceholderData,
    page,
    pageCount,
    update,
  ])
  const hasFilters = q !== '' || status !== 'all' || group !== undefined
  const [dialog, setDialog] = useState<'create' | StudentOut | null>(null)
  const [unsent, setUnsent] = useState<{
    id: number
    identifier: string
    created: boolean
  } | null>(null)

  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: getListStudentsStudentsGetQueryKey(),
    })

  const resend = useResendInvitationStudentsStudentIdInvitationPost({
    mutation: {
      onError: () => {
        toast.error('No se pudo completar la acción. Inténtalo de nuevo.')
        refresh()
      },
    },
  })

  const handleSaved = (
    { student, invitation_sent }: StudentRegistered,
    created: boolean,
  ) => {
    setDialog(null)
    refresh()
    if (invitation_sent === false) {
      setUnsent({ id: student.id, identifier: student.identifier, created })
    } else if (created) {
      toast.success(`Cuenta creada. Invitación enviada a ${student.email}.`)
    } else {
      toast.success(
        invitation_sent
          ? `Cambios guardados. Invitación enviada a ${student.email}.`
          : 'Cambios guardados.',
      )
    }
  }

  const handleResend = (student: Pick<StudentOut, 'id' | 'identifier'>) => {
    setDialog(null)
    resend.mutate(
      { studentId: student.id },
      {
        onSuccess: ({ invitation_sent }) => {
          if (invitation_sent) {
            setUnsent(null)
            toast.success(`Invitación reenviada a ${student.identifier}.`)
          } else {
            setUnsent({
              id: student.id,
              identifier: student.identifier,
              created: false,
            })
          }
        },
        onError: (error) => {
          if (apiErrorCode(error) === 'invalid_status') setUnsent(null)
        },
      },
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <RosterHeader
        actions={
          <>
            <Button
              variant="secondary"
              render={<Link to="/teacher/students/import" />}
            >
              <FileUp /> Importar CSV
            </Button>
            <Button onClick={() => setDialog('create')}>
              <UserPlus /> Registrar alumno
            </Button>
          </>
        }
      />

      {unsent && (
        <Alert className="flex items-center gap-3 border-warning-border bg-warning-soft text-warning-text">
          <Mail />
          <AlertDescription className="flex-1 text-current">
            {unsent.created
              ? `La cuenta de ${unsent.identifier} se ha creado, pero la invitación no se ha enviado. Puedes reenviarla desde su fila.`
              : `No se ha podido enviar la invitación a ${unsent.identifier}. Inténtalo de nuevo más tarde.`}
          </AlertDescription>
          <Button
            variant="secondary"
            className="h-7 px-2.5"
            disabled={resend.isPending}
            onClick={() => handleResend(unsent)}
          >
            <Send /> Reenviar invitación
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-current hover:bg-warning-border/40"
            aria-label="Cerrar aviso"
            onClick={() => setUnsent(null)}
          >
            <X />
          </Button>
        </Alert>
      )}

      <div className="flex flex-wrap gap-2">
        <div className="relative w-full max-w-[360px]">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por nombre, identificador o correo"
            aria-label="Buscar alumno"
            className="pl-9"
          />
        </div>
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
            className="h-[39px] w-[220px] bg-card"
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
        <Select
          value={status}
          items={filterLabels}
          onValueChange={(value) =>
            update({
              status: value === 'all' ? undefined : (value as AccountStatus),
              page: undefined,
            })
          }
        >
          <SelectTrigger
            aria-label="Filtrar por estado"
            className="h-[39px] w-[220px] bg-card"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(filterLabels).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {studentsQuery.isError ? (
        <Alert variant="destructive" className="bg-destructive-soft">
          <CircleAlert />
          <AlertDescription className="flex items-center justify-between gap-3 text-current">
            No se pudo cargar el listado de alumnos.
            <Button
              variant="secondary"
              className="h-7 px-2.5"
              onClick={() => studentsQuery.refetch()}
            >
              Reintentar
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <div
          aria-busy={studentsQuery.isPlaceholderData}
          className="transition-opacity aria-busy:opacity-60"
        >
          {studentsQuery.isPending ? (
            <div
              className="flex flex-col gap-4 p-5"
              role="status"
              aria-label="Cargando alumnos"
            >
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : students.length === 0 ? (
            <Empty className="py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  {hasFilters ? <Search /> : <GraduationCap />}
                </EmptyMedia>
                <EmptyTitle>
                  {hasFilters
                    ? 'Ningún alumno coincide con la búsqueda'
                    : 'Todavía no has registrado alumnos'}
                </EmptyTitle>
                <EmptyDescription>
                  {hasFilters
                    ? 'Prueba con otro nombre, identificador o correo, o cambia los filtros.'
                    : 'Registra a tu primer alumno o importa un archivo CSV con varios.'}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <>
              <StudentsTable
                students={students}
                busy={resend.isPending}
                onEdit={setDialog}
                onResend={handleResend}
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

      {dialog && (
        <StudentDialog
          key={dialog === 'create' ? 'create' : dialog.id}
          student={dialog === 'create' ? undefined : dialog}
          onClose={() => setDialog(null)}
          onSaved={handleSaved}
          onResend={handleResend}
        />
      )}
    </div>
  )
}
