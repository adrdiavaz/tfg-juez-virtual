import { zodResolver } from '@hookform/resolvers/zod'
import { CircleAlert } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import type { TestCaseOut } from '@/api/generated/model'
import {
  useCreateTestCasesActivitiesActivityIdTestCasesPost,
  useUpdateTestCaseActivitiesActivityIdTestCasesCaseIdPatch,
} from '@/api/generated/test-cases/test-cases'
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
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { testCaseSchema, type TestCaseValues } from '@/types/test-cases'
import { testCaseErrorMessage } from '@/utils/test-cases'

type Props = {
  activityId: number
  number: number
  testCase?: TestCaseOut
  onClose: () => void
  onSaved: () => void
  onFailed: () => void
}

export function TestCaseDialog({
  activityId,
  number,
  testCase,
  onClose,
  onSaved,
  onFailed,
}: Props) {
  const create = useCreateTestCasesActivitiesActivityIdTestCasesPost()
  const update = useUpdateTestCaseActivitiesActivityIdTestCasesCaseIdPatch()
  const busy = create.isPending || update.isPending
  const [failure, setFailure] = useState<string | null>(null)
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<TestCaseValues>({
    resolver: zodResolver(testCaseSchema),
    defaultValues: {
      input: testCase?.input ?? '',
      expected_output: testCase?.expected_output ?? '',
      is_public: testCase?.is_public ?? false,
    },
  })

  const onSubmit = (data: TestCaseValues) => {
    setFailure(null)
    const options = {
      onSuccess: onSaved,
      onError: (error: unknown) => {
        setFailure(testCaseErrorMessage(error))
        onFailed()
      },
    }
    if (testCase)
      update.mutate({ activityId, caseId: testCase.id, data }, options)
    else create.mutate({ activityId, data: { cases: [data] } }, options)
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="gap-5 p-7 sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle className="text-xl leading-tight font-semibold">
            {testCase ? `Editar caso ${number}` : 'Añadir caso'}
          </DialogTitle>
          <DialogDescription>
            Al comparar la salida no cuentan los espacios al final de cada línea
            ni los saltos de línea finales.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          className="flex flex-col gap-5"
        >
          {failure && (
            <Alert variant="destructive" className="bg-destructive-soft">
              <CircleAlert />
              <AlertDescription className="text-current">
                {failure}
              </AlertDescription>
            </Alert>
          )}
          <Field data-invalid={!!errors.input}>
            <FieldLabel htmlFor="case-input">Entrada</FieldLabel>
            <Textarea
              id="case-input"
              spellCheck={false}
              className="max-h-48 min-h-24 font-mono"
              aria-invalid={!!errors.input}
              {...register('input')}
            />
            <FieldError errors={[errors.input]} />
          </Field>
          <Field data-invalid={!!errors.expected_output}>
            <FieldLabel htmlFor="case-output">Salida esperada</FieldLabel>
            <Textarea
              id="case-output"
              spellCheck={false}
              className="max-h-48 min-h-24 font-mono"
              aria-invalid={!!errors.expected_output}
              {...register('expected_output')}
            />
            <FieldError errors={[errors.expected_output]} />
          </Field>
          <Controller
            control={control}
            name="is_public"
            render={({ field }) => (
              <label className="flex w-fit items-center gap-3 text-sm">
                <Switch
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
                Mostrar este caso a los estudiantes
              </label>
            )}
          />
          <DialogFooter className="m-0 border-0 bg-transparent p-0">
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={onClose}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {testCase ? 'Guardar' : 'Añadir caso'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
