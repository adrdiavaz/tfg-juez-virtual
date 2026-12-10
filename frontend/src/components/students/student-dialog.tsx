import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { CircleAlert, Info, Mail, Plus, Send, User } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import {
  useListGroupsGroupsGet,
  useRemoveMemberGroupsGroupIdMembersStudentIdDelete,
} from '@/api/generated/groups/groups'
import type { StudentOut, StudentRegistered } from '@/api/generated/model'
import {
  useRegisterStudentStudentsPost,
  useUpdateStudentStudentsStudentIdPatch,
} from '@/api/generated/students/students'
import { GroupPicker } from '@/components/groups/group-picker'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { apiErrorCode, fullName, statusUi } from '@/lib/accounts'
import { groupLabel, refreshRoster } from '@/lib/groups'

const schema = z.object({
  first_name: z.string().trim().min(1, 'Introduce el nombre.').max(255),
  last_name: z.string().trim().min(1, 'Introduce los apellidos.').max(255),
  identifier: z
    .string()
    .trim()
    .min(1, 'Introduce el identificador o el nombre de usuario.')
    .max(255),
  email: z
    .string()
    .trim()
    .pipe(z.email('Introduce un correo electrónico válido.')),
})

type Values = z.infer<typeof schema>

type Props = {
  student?: StudentOut
  onClose: () => void
  onSaved: (result: StudentRegistered, created: boolean) => void
  onResend: (student: StudentOut) => void
}

export function StudentDialog({ student, onClose, onSaved, onResend }: Props) {
  const registerStudent = useRegisterStudentStudentsPost()
  const update = useUpdateStudentStudentsStudentIdPatch()
  const [failed, setFailed] = useState(false)
  const [existing, setExisting] = useState<StudentOut | null>(null)
  const queryClient = useQueryClient()
  const removeMember = useRemoveMemberGroupsGroupIdMembersStudentIdDelete()
  const allGroups = useListGroupsGroupsGet().data ?? []
  const [groupIds, setGroupIds] = useState<number[]>([])
  const [submitted, setSubmitted] = useState<Values | null>(null)
  const [grouped, setGrouped] = useState(false)
  const [removed, setRemoved] = useState<number[]>([])
  const [marked, setMarked] = useState<number[]>([])
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      first_name: student?.first_name ?? '',
      last_name: student?.last_name ?? '',
      identifier: student?.identifier ?? '',
      email: student?.email ?? '',
    },
  })
  const isPending =
    registerStudent.isPending || update.isPending || removeMember.isPending
  const chosen = allGroups.filter((g) => groupIds.includes(g.id))
  const chosenNames = chosen.map((g) => groupLabel(g)).join(', ')
  const currentGroups = (student?.groups ?? []).filter(
    (g) => !removed.includes(g.id),
  )

  const onError = (error: unknown) => {
    const code = apiErrorCode(error)
    if (code === 'identifier_taken') {
      setError('identifier', {
        message: 'Este identificador ya pertenece a otra cuenta.',
      })
    } else if (code === 'email_taken') {
      setError('email', { message: 'Este correo ya pertenece a otra cuenta.' })
    } else {
      setFailed(true)
    }
  }

  const onSubmit = (data: Values) => {
    setFailed(false)
    if (student) {
      update.mutate(
        { studentId: student.id, data },
        {
          onSuccess: (result) => onSaved({ ...result, existing: false }, false),
          onError,
        },
      )
    } else {
      registerStudent.mutate(
        { data: { ...data, group_ids: groupIds } },
        {
          onSuccess: (result) => {
            if (!result.existing) return onSaved(result, true)
            setSubmitted(data)
            setExisting(result.student)
            if (groupIds.length > 0) {
              setGrouped(true)
              refreshRoster(queryClient)
            }
          },
          onError,
        },
      )
    }
  }

  const addExistingToGroups = () => {
    if (!submitted) return
    setFailed(false)
    registerStudent.mutate(
      { data: { ...submitted, group_ids: groupIds } },
      {
        onSuccess: () => {
          setGrouped(true)
          refreshRoster(queryClient)
        },
        onError,
      },
    )
  }

  const removeFromGroups = async () => {
    if (!student) return
    setFailed(false)
    try {
      await Promise.all(
        marked.map((groupId) =>
          removeMember.mutateAsync({ groupId, studentId: student.id }),
        ),
      )
      setRemoved((ids) => [...ids, ...marked])
      setMarked([])
      toast.success('Alumno retirado de los grupos seleccionados.')
    } catch {
      setFailed(true)
    } finally {
      refreshRoster(queryClient)
    }
  }

  if (existing) {
    const status = statusUi[existing.status]
    return (
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="gap-5 p-7 sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle className="text-xl leading-tight font-semibold">
              Este alumno ya tiene cuenta
            </DialogTitle>
            <DialogDescription>
              Los datos de la cuenta existente no se han modificado y no se ha
              enviado ninguna invitación nueva.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1 rounded-lg bg-muted p-4 text-sm">
            <div className="font-medium">{fullName(existing)}</div>
            <div className="text-muted-foreground">
              {existing.identifier} · {existing.email}
            </div>
            <Badge variant={status.variant} className="mt-2 self-start">
              <status.icon aria-hidden /> {status.label}
            </Badge>
          </div>
          {failed && (
            <Alert variant="destructive" className="bg-destructive-soft">
              <CircleAlert />
              <AlertDescription className="text-current">
                No se pudo añadir a los grupos. Inténtalo de nuevo más tarde.
              </AlertDescription>
            </Alert>
          )}
          {grouped ? (
            <p className="text-sm">Se ha añadido a {chosenNames}.</p>
          ) : (
            allGroups.length > 0 && (
              <Field>
                <FieldLabel htmlFor="existing-groups">
                  Añadir a mis grupos
                </FieldLabel>
                <GroupPicker
                  id="existing-groups"
                  groups={allGroups}
                  value={groupIds}
                  onChange={setGroupIds}
                />
              </Field>
            )
          )}
          <DialogFooter className="m-0 border-0 bg-transparent p-0">
            <Button
              variant={grouped ? 'default' : 'secondary'}
              onClick={onClose}
            >
              Cerrar
            </Button>
            {!grouped && allGroups.length > 0 && (
              <Button
                disabled={groupIds.length === 0 || isPending}
                onClick={addExistingToGroups}
              >
                <Plus /> Añadir a {chosenNames || 'grupos'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !isPending && onClose()}>
      <DialogContent className="gap-5 p-7 sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="text-xl leading-tight font-semibold">
            {student ? 'Editar alumno' : 'Registrar alumno'}
          </DialogTitle>
          <DialogDescription>
            {student
              ? `${student.identifier} · cuenta ${statusUi[student.status].label.toLowerCase()}`
              : 'La cuenta quedará pendiente de activación y se enviará una invitación por correo.'}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          className="flex flex-col gap-5"
        >
          {failed && (
            <Alert variant="destructive" className="bg-destructive-soft">
              <CircleAlert />
              <AlertDescription className="text-current">
                No se pudieron guardar los datos. Inténtalo de nuevo más tarde.
              </AlertDescription>
            </Alert>
          )}

          <FieldGroup className="gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={!!errors.first_name}>
                <FieldLabel htmlFor="first_name">Nombre</FieldLabel>
                <Input
                  id="first_name"
                  autoComplete="off"
                  aria-invalid={!!errors.first_name}
                  {...register('first_name')}
                />
                <FieldError errors={[errors.first_name]} />
              </Field>
              <Field data-invalid={!!errors.last_name}>
                <FieldLabel htmlFor="last_name">Apellidos</FieldLabel>
                <Input
                  id="last_name"
                  autoComplete="off"
                  aria-invalid={!!errors.last_name}
                  {...register('last_name')}
                />
                <FieldError errors={[errors.last_name]} />
              </Field>
            </div>
            <Field data-invalid={!!errors.identifier}>
              <FieldLabel htmlFor="identifier">
                Identificador o nombre de usuario
              </FieldLabel>
              <div className="relative">
                <User className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="identifier"
                  autoComplete="off"
                  className="pl-9"
                  aria-invalid={!!errors.identifier}
                  {...register('identifier')}
                />
              </div>
              <FieldError errors={[errors.identifier]} />
            </Field>
            <Field data-invalid={!!errors.email}>
              <FieldLabel htmlFor="email">Correo electrónico</FieldLabel>
              <div className="relative">
                <Mail className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="email"
                  type="email"
                  autoComplete="off"
                  className="pl-9"
                  aria-invalid={!!errors.email}
                  {...register('email')}
                />
              </div>
              <FieldError errors={[errors.email]} />
            </Field>
            {!student && allGroups.length > 0 && (
              <Field>
                <FieldLabel htmlFor="groups">
                  Añadir a mis grupos (opcional)
                </FieldLabel>
                <GroupPicker
                  id="groups"
                  groups={allGroups}
                  value={groupIds}
                  onChange={setGroupIds}
                />
              </Field>
            )}
          </FieldGroup>

          {student?.status === 'pending' && (
            <div className="flex gap-3 rounded-lg bg-muted p-3 text-sm text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0" />
              <p>
                La cuenta aún no está activada. Si cambias el correo, la
                invitación se reenviará a la nueva dirección.
              </p>
            </div>
          )}

          {currentGroups.length > 0 && (
            <fieldset className="overflow-hidden rounded-lg border">
              <legend className="sr-only">Tus grupos en los que está</legend>
              <div className="bg-muted px-3.5 py-2.5 text-xs font-semibold text-muted-foreground">
                Tus grupos en los que está
              </div>
              {currentGroups.map((group) => (
                <label
                  key={group.id}
                  className="flex items-center gap-3 border-t px-3.5 py-2.5 text-sm font-medium"
                >
                  <Checkbox
                    aria-label={groupLabel(group)}
                    checked={marked.includes(group.id)}
                    onCheckedChange={(checked) =>
                      setMarked((ids) =>
                        checked
                          ? [...ids, group.id]
                          : ids.filter((id) => id !== group.id),
                      )
                    }
                  />
                  {groupLabel(group)}
                </label>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t px-3.5 py-2.5">
                <span className="text-xs text-muted-foreground">
                  Retirarlo de los grupos seleccionados conserva sus entregas y
                  resultados.
                </span>
                <Button
                  type="button"
                  variant="destructive"
                  className="h-7 px-2.5"
                  disabled={marked.length === 0 || isPending}
                  onClick={removeFromGroups}
                >
                  Retirar de{' '}
                  {currentGroups
                    .filter((g) => marked.includes(g.id))
                    .map(groupLabel)
                    .join(', ') || 'grupos'}
                </Button>
              </div>
            </fieldset>
          )}

          <DialogFooter className="m-0 border-0 bg-transparent p-0 sm:justify-between">
            {student?.status === 'pending' ? (
              <Button
                type="button"
                variant="secondary"
                disabled={isPending}
                onClick={() => onResend(student)}
              >
                <Send /> Reenviar invitación
              </Button>
            ) : (
              <span />
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                type="button"
                variant="secondary"
                disabled={isPending}
                onClick={onClose}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {student ? (
                  'Guardar cambios'
                ) : (
                  <>
                    <Send /> Registrar y enviar invitación
                  </>
                )}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
