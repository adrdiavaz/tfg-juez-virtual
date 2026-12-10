import { zodResolver } from '@hookform/resolvers/zod'
import { CircleAlert } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import type { GroupOut } from '@/api/generated/model'
import { useCreateGroupGroupsPost } from '@/api/generated/groups/groups'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { apiErrorCode } from '@/lib/accounts'

const schema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Introduce el nombre del grupo.')
    .max(100, 'El nombre no puede superar los 100 caracteres.'),
})

type Values = z.infer<typeof schema>

type Props = {
  subject: { id: number; name: string }
  onClose: () => void
  onCreated: (group: GroupOut) => void
}

export function GroupDialog({ subject, onClose, onCreated }: Props) {
  const create = useCreateGroupGroupsPost()
  const [failed, setFailed] = useState(false)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: '' },
  })

  const onSubmit = (data: Values) => {
    setFailed(false)
    create.mutate(
      { data: { ...data, subject_id: subject.id } },
      {
        onSuccess: onCreated,
        onError: (error) => {
          if (apiErrorCode(error) === 'group_name_taken') {
            setError('name', {
              message: 'Ya existe un grupo con este nombre en la asignatura.',
            })
          } else {
            setFailed(true)
          }
        },
      },
    )
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !create.isPending && onClose()}
    >
      <DialogContent className="gap-5 p-7 sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="text-xl leading-tight font-semibold">
            Crear grupo
          </DialogTitle>
          <DialogDescription>
            Se creará en {subject.name}. Después podrás añadir a los alumnos
            registrados.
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
                No se pudo crear el grupo. Inténtalo de nuevo más tarde.
              </AlertDescription>
            </Alert>
          )}
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="name">Nombre</FieldLabel>
            <Input
              id="name"
              autoComplete="off"
              aria-invalid={!!errors.name}
              {...register('name')}
            />
            <FieldError errors={[errors.name]} />
          </Field>
          <DialogFooter className="m-0 border-0 bg-transparent p-0">
            <Button
              type="button"
              variant="secondary"
              disabled={create.isPending}
              onClick={onClose}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={create.isPending}>
              Crear grupo
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
