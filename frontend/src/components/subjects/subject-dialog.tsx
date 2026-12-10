import { zodResolver } from '@hookform/resolvers/zod'
import { CircleAlert } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import type { SubjectOut } from '@/api/generated/model'
import {
  useCreateSubjectSubjectsPost,
  useRenameSubjectSubjectsSubjectIdPatch,
} from '@/api/generated/subjects/subjects'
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
    .min(1, 'Introduce el nombre de la asignatura.')
    .max(100, 'El nombre no puede superar los 100 caracteres.'),
})

type Values = z.infer<typeof schema>

type Props = {
  subject?: SubjectOut
  onClose: () => void
  onCreated: (subject: SubjectOut) => void
}

export function SubjectDialog({ subject, onClose, onCreated }: Props) {
  const create = useCreateSubjectSubjectsPost()
  const rename = useRenameSubjectSubjectsSubjectIdPatch()
  const mutation = subject ? rename : create
  const [failed, setFailed] = useState(false)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: subject?.name ?? '' },
  })

  const onSubmit = (data: Values) => {
    setFailed(false)
    const options = {
      onSuccess: onCreated,
      onError: (error: unknown) => {
        if (apiErrorCode(error) === 'subject_name_taken') {
          setError('name', {
            message: 'Ya existe una asignatura con este nombre.',
          })
        } else {
          setFailed(true)
        }
      },
    }
    if (subject) rename.mutate({ subjectId: subject.id, data }, options)
    else create.mutate({ data }, options)
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !mutation.isPending && onClose()}
    >
      <DialogContent className="gap-5 p-7 sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="text-xl leading-tight font-semibold">
            {subject ? 'Renombrar asignatura' : 'Crear asignatura'}
          </DialogTitle>
          <DialogDescription>
            {subject
              ? 'Los grupos y los profesores no cambian.'
              : 'Quedarás como profesor de la asignatura y podrás añadir a otros profesores y crear sus grupos.'}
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
                No se pudo crear la asignatura. Inténtalo de nuevo más tarde.
              </AlertDescription>
            </Alert>
          )}
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="subject-name">Nombre</FieldLabel>
            <Input
              id="subject-name"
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
              disabled={mutation.isPending}
              onClick={onClose}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {subject ? 'Guardar' : 'Crear asignatura'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
