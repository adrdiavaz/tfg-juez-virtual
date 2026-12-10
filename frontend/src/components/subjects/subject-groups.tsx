import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  useAddMembersGroupsGroupIdMembersPost,
  useGetGroupGroupsGroupIdGet,
  useListGroupsGroupsGet,
  useRemoveMemberGroupsGroupIdMembersStudentIdDelete,
} from '@/api/generated/groups/groups'
import type { AccountOut, GroupOut, SubjectOut } from '@/api/generated/model'
import { useListStudentsStudentsGet } from '@/api/generated/students/students'
import { GroupDialog } from '@/components/groups/group-dialog'
import { LoadError } from '@/components/shared/load-error'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { fullName, initials } from '@/lib/accounts'
import { refreshRoster } from '@/lib/groups'
import { cn } from '@/lib/utils'

type Props = {
  subject: SubjectOut
  groupId: number | undefined
  onSelect: (groupId: number) => void
}

const studentsLabel = (count: number) =>
  `${count} ${count === 1 ? 'estudiante' : 'estudiantes'}`

export function SubjectGroups({ subject, groupId, onSelect }: Props) {
  const queryClient = useQueryClient()
  const [creating, setCreating] = useState(false)
  const groupsQuery = useListGroupsGroupsGet({ subject_id: subject.id })
  const groups = groupsQuery.data ?? []
  const selected = groups.find((g) => g.id === groupId) ?? groups[0]

  return (
    <div className="grid gap-x-10 gap-y-4 lg:grid-cols-[360px_1fr]">
      <div className="flex flex-col gap-3">
        <Button className="self-start" onClick={() => setCreating(true)}>
          <Plus /> Crear grupo
        </Button>
        {groupsQuery.isError ? (
          <LoadError
            message="No se pudo cargar el listado de grupos."
            onRetry={() => groupsQuery.refetch()}
          />
        ) : groupsQuery.isPending ? (
          <div
            className="flex flex-col gap-4"
            role="status"
            aria-label="Cargando grupos"
          >
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : groups.length === 0 ? (
          <div className="flex flex-col gap-1 py-4 text-sm">
            <p className="font-medium">Esta asignatura aún no tiene grupos</p>
            <p className="text-muted-foreground">
              Crea uno, por ejemplo el de mañana o el de tarde, para organizar a
              sus alumnos.
            </p>
          </div>
        ) : (
          <ul className="border-t">
            {groups.map((group) => (
              <li key={group.id} className="border-b">
                <button
                  type="button"
                  aria-current={group.id === selected?.id || undefined}
                  onClick={() => onSelect(group.id)}
                  className={cn(
                    'flex w-full items-center justify-between gap-3 px-3 py-3 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50',
                    group.id === selected?.id &&
                      'bg-primary-soft text-primary hover:bg-primary-soft',
                  )}
                >
                  <span className="leading-tight">
                    <span className="block font-medium">{group.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {studentsLabel(group.member_count)}
                    </span>
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {selected && (
        <GroupComposition
          key={selected.id}
          group={selected}
          onChanged={() => refreshRoster(queryClient)}
        />
      )}

      {creating && (
        <GroupDialog
          subject={subject}
          onClose={() => setCreating(false)}
          onCreated={(group) => {
            setCreating(false)
            refreshRoster(queryClient)
            onSelect(group.id)
            toast.success(`Grupo ${group.name} creado.`)
          }}
        />
      )}
    </div>
  )
}

function GroupComposition({
  group,
  onChanged,
}: {
  group: GroupOut
  onChanged: () => void
}) {
  const detailQuery = useGetGroupGroupsGroupIdGet(group.id)
  const members = detailQuery.data?.members ?? []
  const [search, setSearch] = useState('')
  const debounced = useDebouncedValue(search.trim())
  const [candidate, setCandidate] = useState<AccountOut | null>(null)

  const candidatesQuery = useListStudentsStudentsGet(
    { search: debounced || undefined, page_size: 20 },
    { query: { placeholderData: keepPreviousData } },
  )
  const memberIds = new Set(members.map((m) => m.id))
  const candidates = (candidatesQuery.data?.items ?? []).filter(
    (s) => !memberIds.has(s.id),
  )

  const failed = () =>
    toast.error('No se pudo completar la acción. Inténtalo de nuevo.')
  const add = useAddMembersGroupsGroupIdMembersPost({
    mutation: { onError: failed },
  })
  const remove = useRemoveMemberGroupsGroupIdMembersStudentIdDelete({
    mutation: { onError: failed, onSettled: onChanged },
  })

  const handleAdd = () => {
    if (!candidate) return
    add.mutate(
      { groupId: group.id, data: { student_ids: [candidate.id] } },
      {
        onSuccess: () => {
          toast.success(`${fullName(candidate)} añadido a ${group.name}.`)
          setCandidate(null)
          setSearch('')
          onChanged()
        },
      },
    )
  }

  return (
    <section aria-labelledby="composition" className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <label htmlFor="add-student" className="sr-only">
          Añadir alumnos registrados
        </label>
        <div className="flex gap-2">
          <Combobox
            items={candidates}
            value={candidate}
            onValueChange={setCandidate}
            inputValue={search}
            onInputValueChange={setSearch}
            filter={null}
            itemToStringLabel={(s: AccountOut) => fullName(s)}
            isItemEqualToValue={(a: AccountOut, b: AccountOut) => a.id === b.id}
          >
            <div className="relative flex-1">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <ComboboxInput
                id="add-student"
                placeholder="Añadir alumnos: buscar por nombre o identificador"
                className="pl-9"
              />
            </div>
            <ComboboxContent>
              <ComboboxEmpty>
                Ningún alumno coincide con la búsqueda.
              </ComboboxEmpty>
              <ComboboxList>
                {(student: AccountOut) => (
                  <ComboboxItem key={student.id} value={student}>
                    <span className="leading-tight">
                      <span className="block">{fullName(student)}</span>
                      <span className="text-xs text-muted-foreground">
                        {student.identifier}
                      </span>
                    </span>
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
          <Button disabled={!candidate || add.isPending} onClick={handleAdd}>
            <Plus /> Añadir
          </Button>
        </div>
      </div>

      <div className="flex items-baseline justify-between gap-4">
        <h2 id="composition" className="text-lg font-semibold">
          Composición de {group.name}
        </h2>
        <span className="text-sm text-muted-foreground">
          {studentsLabel(detailQuery.data?.member_count ?? group.member_count)}
        </span>
      </div>

      {detailQuery.isError ? (
        <LoadError
          message="No se pudo cargar la composición del grupo."
          onRetry={() => detailQuery.refetch()}
        />
      ) : detailQuery.isPending ? (
        <div
          className="flex flex-col gap-4"
          role="status"
          aria-label="Cargando alumnos del grupo"
        >
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : members.length === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">
          Este grupo aún no tiene alumnos. Búscalos arriba para añadirlos.
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Alumno</TableHead>
              <TableHead>
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((member) => (
              <TableRow key={member.id}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <Avatar>
                      <AvatarFallback className="bg-avatar text-xs font-semibold text-primary">
                        {initials(member)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="leading-tight">
                      <div className="font-medium">{fullName(member)}</div>
                      <div className="text-xs text-muted-foreground">
                        {member.email}
                      </div>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="pr-0 text-right">
                  <Button
                    variant="destructive"
                    className="h-7 px-2.5"
                    disabled={remove.isPending}
                    aria-label={`Quitar a ${fullName(member)} del grupo`}
                    onClick={() =>
                      remove.mutate({
                        groupId: group.id,
                        studentId: member.id,
                      })
                    }
                  >
                    Quitar del grupo
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <p className="text-xs text-muted-foreground">
        Quitar a un alumno del grupo no elimina sus entregas ni sus resultados.
      </p>
    </section>
  )
}
