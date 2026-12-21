import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { Search, Shield, UserPlus } from 'lucide-react'
import { useId, useState } from 'react'
import { toast } from 'sonner'
import { apiErrorCode } from '@/api/errors'
import {
  getListActivityTeachersActivitiesActivityIdCollaboratorsGetQueryKey,
  useAddCollaboratorActivitiesActivityIdCollaboratorsPost,
  useListActivityTeachersActivitiesActivityIdCollaboratorsGet,
  useRemoveCollaboratorActivitiesActivityIdCollaboratorsTeacherIdDelete,
} from '@/api/generated/activities/activities'
import type { AccountOut, AccountStatus } from '@/api/generated/model'
import { useListTeacherCandidatesSubjectsTeacherCandidatesGet } from '@/api/generated/subjects/subjects'
import { LoadError } from '@/components/shared/load-error'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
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
import { statusUi } from '@/constants/accounts'
import { roleLabels } from '@/constants/activities'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { refreshActivities } from '@/services/activities'
import { fullName, initials } from '@/utils/accounts'
import {
  collaboratorErrorMessage,
  collaboratorRemoveErrorMessage,
} from '@/utils/activities'

type Props = {
  activityId: number
  canManage: boolean
  isRetired: boolean
}

export function CollaboratorsStep({ activityId, canManage, isRetired }: Props) {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [candidate, setCandidate] = useState<AccountOut | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [highlighted, setHighlighted] = useState<AccountOut | undefined>()
  const inputId = useId()
  const errorId = useId()
  const debounced = useDebouncedValue(search.trim())

  const editable = canManage && !isRetired
  const listKey =
    getListActivityTeachersActivitiesActivityIdCollaboratorsGetQueryKey(
      activityId,
    )
  const listQuery =
    useListActivityTeachersActivitiesActivityIdCollaboratorsGet(activityId)
  const teachers = listQuery.data ?? []
  const candidatesQuery = useListTeacherCandidatesSubjectsTeacherCandidatesGet(
    { search: debounced || undefined },
    { query: { enabled: editable, placeholderData: keepPreviousData } },
  )
  const listed = new Set(teachers.map((t) => t.id))
  const suggestions = (candidatesQuery.data ?? []).filter(
    (t) => !listed.has(t.id),
  )

  const typed = search.trim()
  const credential =
    candidate && search === fullName(candidate) ? candidate.identifier : typed

  const add = useAddCollaboratorActivitiesActivityIdCollaboratorsPost({
    mutation: {
      onError: () => refreshActivities(queryClient),
      onSuccess: (updated) => {
        queryClient.setQueryData(listKey, updated)
        toast.success('Colaborador añadido.')
        setCandidate(null)
        setSearch('')
        setError(null)
      },
    },
  })
  const remove =
    useRemoveCollaboratorActivitiesActivityIdCollaboratorsTeacherIdDelete({
      mutation: {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: listKey })
          toast.success('Colaborador retirado.')
        },
        onError: () => refreshActivities(queryClient),
      },
    })

  const handleRemove = (teacherId: number, name: string) =>
    remove.mutate(
      { activityId, teacherId },
      {
        onError: (e) =>
          toast.error(collaboratorRemoveErrorMessage(apiErrorCode(e), name)),
      },
    )

  const handleAdd = () => {
    if (!credential || add.isPending) return
    setError(null)
    add.mutate(
      { activityId, data: { credential } },
      {
        onError: (e) =>
          setError(collaboratorErrorMessage(apiErrorCode(e), typed)),
      },
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Colaboradores</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Los colaboradores gestionan la actividad, salvo eliminarla o retirarla
          y gestionar colaboradores.
        </p>
      </div>

      {editable && (
        <Field>
          <FieldLabel htmlFor={inputId}>Añadir profesor</FieldLabel>
          <div className="flex gap-2">
            <Combobox
              items={suggestions}
              value={candidate}
              onValueChange={setCandidate}
              onItemHighlighted={(item) => setHighlighted(item)}
              inputValue={search}
              onInputValueChange={(value, details) => {
                if (
                  details.reason !== 'input-change' &&
                  details.reason !== 'item-press'
                ) {
                  return
                }
                setSearch(value)
                setError(null)
              }}
              filter={null}
              itemToStringLabel={(t: AccountOut) => fullName(t)}
              isItemEqualToValue={(a: AccountOut, b: AccountOut) =>
                a.id === b.id
              }
            >
              <div className="relative flex-1">
                <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <ComboboxInput
                  id={inputId}
                  maxLength={255}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? errorId : undefined}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' || highlighted) return
                    event.preventDefault()
                    handleAdd()
                  }}
                  placeholder="Buscar por nombre, identificador o correo"
                  className={error ? 'pl-9 border-destructive' : 'pl-9'}
                />
              </div>
              <ComboboxContent>
                <ComboboxEmpty>
                  Sin sugerencias. Pulsa «Añadir» para buscar exactamente lo
                  escrito.
                </ComboboxEmpty>
                <ComboboxList>
                  {(teacher: AccountOut) => (
                    <ComboboxItem key={teacher.id} value={teacher}>
                      <span className="leading-tight">
                        <span className="block">{fullName(teacher)}</span>
                        <span className="text-xs text-muted-foreground">
                          {teacher.identifier}
                        </span>
                      </span>
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
            <Button disabled={!credential || add.isPending} onClick={handleAdd}>
              <UserPlus /> Añadir
            </Button>
          </div>
          <FieldError id={errorId}>{error}</FieldError>
        </Field>
      )}

      {listQuery.isError ? (
        <LoadError
          message="No se pudieron cargar los colaboradores."
          onRetry={() => listQuery.refetch()}
        />
      ) : listQuery.isPending ? (
        <Skeleton
          className="h-32 w-full"
          role="status"
          aria-label="Cargando colaboradores"
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Profesor</TableHead>
              <TableHead>Papel</TableHead>
              <TableHead>
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {teachers.map((teacher) => {
              const name = fullName(teacher)
              const isOwner = teacher.role === 'owner'
              return (
                <TableRow key={teacher.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <Avatar>
                        <AvatarFallback className="bg-avatar text-xs font-semibold text-primary">
                          {initials(teacher)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="leading-tight">
                        <div className="font-medium">{name}</div>
                        <div className="text-xs text-muted-foreground">
                          {teacher.email}
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={isOwner ? 'primary' : 'neutral'}>
                        {isOwner && <Shield aria-hidden />}
                        {roleLabels[teacher.role]}
                      </Badge>
                      {teacher.status !== 'active' && (
                        <AccountStatusBadge status={teacher.status} />
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    {editable && !isOwner ? (
                      <Button
                        variant="destructive"
                        className="h-7 px-2.5"
                        disabled={remove.isPending}
                        aria-label={`Retirar a ${name} como colaborador`}
                        onClick={() => handleRemove(teacher.id, name)}
                      >
                        Retirar
                      </Button>
                    ) : (
                      <span aria-hidden className="text-muted-foreground">
                        —
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}

      <p className="text-xs text-muted-foreground">
        {!canManage
          ? 'Eres colaborador: ves esta lista sin poder modificarla.'
          : isRetired
            ? 'La actividad está retirada: la lista es de solo consulta.'
            : 'Los cambios se aplican al momento. Los responsables son los profesores de la asignatura.'}
      </p>
    </div>
  )
}

function AccountStatusBadge({ status }: { status: AccountStatus }) {
  const ui = statusUi[status]
  return (
    <Badge variant={ui.variant}>
      <ui.icon aria-hidden /> {ui.label}
    </Badge>
  )
}
