import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  useListTeacherCandidatesSubjectsTeacherCandidatesGet,
  useAddTeacherSubjectsSubjectIdTeachersPost,
  useRemoveTeacherSubjectsSubjectIdTeachersTeacherIdDelete,
} from '@/api/generated/subjects/subjects'
import type { AccountOut, SubjectOut } from '@/api/generated/model'
import { Button } from '@/components/ui/button'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { apiErrorCode } from '@/api/errors'
import { fullName } from '@/utils/accounts'
import { refreshRoster } from '@/services/roster'

export function SubjectTeachers({ subject }: { subject: SubjectOut }) {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const debounced = useDebouncedValue(search.trim())
  const [candidate, setCandidate] = useState<AccountOut | null>(null)
  const candidatesQuery = useListTeacherCandidatesSubjectsTeacherCandidatesGet(
    { search: debounced || undefined },
    { query: { placeholderData: keepPreviousData } },
  )
  const current = new Set(subject.teachers.map((t) => t.id))
  const candidates = (candidatesQuery.data ?? []).filter(
    (t) => !current.has(t.id),
  )
  const refresh = () => refreshRoster(queryClient)
  const failed = (error: unknown) =>
    toast.error(
      apiErrorCode(error) === 'teacher_not_found'
        ? 'No hay ningún profesor activo con ese identificador o correo.'
        : apiErrorCode(error) === 'subject_needs_teacher'
          ? 'La asignatura debe tener al menos un profesor.'
          : 'No se pudo completar la acción. Inténtalo de nuevo.',
    )
  const add = useAddTeacherSubjectsSubjectIdTeachersPost({
    mutation: { onError: failed, onSuccess: refresh },
  })
  const remove = useRemoveTeacherSubjectsSubjectIdTeachersTeacherIdDelete({
    mutation: { onError: failed, onSuccess: refresh },
  })

  const handleAdd = () => {
    if (!candidate) return
    add.mutate(
      { subjectId: subject.id, data: { credential: candidate.identifier } },
      {
        onSuccess: () => {
          setCandidate(null)
          setSearch('')
        },
      },
    )
  }

  return (
    <section aria-labelledby="subject-teachers" className="flex flex-col gap-3">
      <h2 id="subject-teachers" className="text-lg font-semibold">
        Profesores de {subject.name}
      </h2>
      <div className="flex max-w-[640px] gap-2">
        <Combobox
          items={candidates}
          value={candidate}
          onValueChange={setCandidate}
          inputValue={search}
          onInputValueChange={setSearch}
          filter={null}
          itemToStringLabel={(t: AccountOut) => fullName(t)}
          isItemEqualToValue={(a: AccountOut, b: AccountOut) => a.id === b.id}
        >
          <div className="relative flex-1">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <ComboboxInput
              aria-label="Añadir profesor"
              placeholder="Buscar por nombre, identificador o correo"
              className="pl-9"
            />
          </div>
          <ComboboxContent>
            <ComboboxEmpty>
              Ningún profesor coincide con la búsqueda.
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
        <Button disabled={!candidate || add.isPending} onClick={handleAdd}>
          <Plus /> Añadir profesor
        </Button>
      </div>
      <ul className="max-w-[640px] border-t">
        {subject.teachers.map((teacher) => (
          <li
            key={teacher.id}
            className="flex items-center justify-between gap-3 border-b px-3 py-3"
          >
            <span className="leading-tight">
              <span className="block font-medium">{fullName(teacher)}</span>
              <span className="text-xs text-muted-foreground">
                {teacher.email}
              </span>
            </span>
            <Button
              variant="destructive"
              className="h-7 px-2.5"
              disabled={remove.isPending}
              aria-label={`Quitar a ${fullName(teacher)} de la asignatura`}
              onClick={() =>
                remove.mutate({ subjectId: subject.id, teacherId: teacher.id })
              }
            >
              Quitar
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
