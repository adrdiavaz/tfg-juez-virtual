import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Lock, Pencil, Plus, Trash2, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type {
  ArchiveError,
  ProgrammingLanguage,
  TestCaseIn,
  TestCaseOut,
} from '@/api/generated/model'
import {
  getListTestCasesActivitiesActivityIdTestCasesGetQueryKey,
  useCreateTestCasesActivitiesActivityIdTestCasesPost,
  useDeleteTestCaseActivitiesActivityIdTestCasesCaseIdDelete,
  useListTestCasesActivitiesActivityIdTestCasesGet,
  usePreviewTestCasesImportActivitiesActivityIdTestCasesImportPreviewPost,
  useUpdateTestCaseActivitiesActivityIdTestCasesCaseIdPatch,
} from '@/api/generated/test-cases/test-cases'
import { ReferenceSolution } from '@/components/activities/reference-solution'
import { TestCaseDialog } from '@/components/activities/test-case-dialog'
import {
  ImportPreview,
  ImportRejected,
} from '@/components/activities/test-cases-import'
import { TestCasesTable } from '@/components/activities/test-cases-table'
import { LoadError } from '@/components/shared/load-error'
import { Alert, AlertDescription } from '@/components/ui/alert'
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
import { Skeleton } from '@/components/ui/skeleton'
import { MAX_CASES_ARCHIVE_BYTES } from '@/constants/test-cases'
import { refreshActivities } from '@/services/activities'
import {
  archiveErrors,
  casesLabel,
  publicCasesLabel,
  testCaseErrorMessage,
} from '@/utils/test-cases'

type Props = {
  activityId: number
  language: ProgrammingLanguage
  readOnly: boolean
  canValidate: boolean
  lockedNotice: string | null
  statusText: string
  onDirtyChange: (dirty: boolean) => void
  onBack: () => void
  onNext: () => void
}

type Numbered = { testCase: TestCaseOut; number: number }

export function TestCasesStep({
  activityId,
  language,
  readOnly,
  canValidate,
  lockedNotice,
  statusText,
  onDirtyChange,
  onBack,
  onNext,
}: Props) {
  const queryClient = useQueryClient()
  const fileInput = useRef<HTMLInputElement>(null)
  const [editing, setEditing] = useState<Numbered | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Numbered | null>(null)
  const [preview, setPreview] = useState<{
    fileName: string
    cases: TestCaseIn[]
  } | null>(null)
  const [rejected, setRejected] = useState<{
    fileName: string
    errors: ArchiveError[]
  } | null>(null)

  const listKey =
    getListTestCasesActivitiesActivityIdTestCasesGetQueryKey(activityId)
  const listQuery = useListTestCasesActivitiesActivityIdTestCasesGet(activityId)
  const cases = listQuery.data ?? []

  const importing = !readOnly && preview !== null
  useEffect(() => {
    onDirtyChange(importing)
  }, [importing, onDirtyChange])

  const refresh = () => refreshActivities(queryClient)
  const onError = (error: unknown) => {
    toast.error(testCaseErrorMessage(error))
    refresh()
  }

  const toggle = useUpdateTestCaseActivitiesActivityIdTestCasesCaseIdPatch({
    mutation: {
      onMutate: async ({ caseId, data }) => {
        await queryClient.cancelQueries({ queryKey: listKey })
        const previous = queryClient
          .getQueryData<TestCaseOut[]>(listKey)
          ?.find((c) => c.id === caseId)?.is_public
        queryClient.setQueryData<TestCaseOut[]>(listKey, (current) =>
          current?.map((c) =>
            c.id === caseId ? { ...c, is_public: data.is_public ?? false } : c,
          ),
        )
        return { caseId, previous }
      },
      onError: (error, _variables, context) => {
        if (context?.previous !== undefined) {
          const previous = context.previous
          queryClient.setQueryData<TestCaseOut[]>(listKey, (current) =>
            current?.map((c) =>
              c.id === context.caseId ? { ...c, is_public: previous } : c,
            ),
          )
        }
        onError(error)
      },
      onSettled: () => {
        queryClient.invalidateQueries({ queryKey: listKey })
      },
    },
  })
  const remove = useDeleteTestCaseActivitiesActivityIdTestCasesCaseIdDelete({
    mutation: {
      onSuccess: () => {
        toast.success('Caso eliminado.')
        refresh()
      },
      onError,
      onSettled: () => setDeleting(null),
    },
  })
  const upload =
    usePreviewTestCasesImportActivitiesActivityIdTestCasesImportPreviewPost({
      mutation: {
        onSuccess: (valid, { data }) => {
          setRejected(null)
          setPreview({ fileName: (data.file as File).name, cases: valid })
        },
        onError: (error, { data }) => {
          const errors = archiveErrors(error)
          if (errors)
            setRejected({ fileName: (data.file as File).name, errors })
          else {
            setRejected(null)
            onError(error)
          }
        },
      },
    })
  const confirm = useCreateTestCasesActivitiesActivityIdTestCasesPost({
    mutation: {
      onSuccess: (created) => {
        toast.success(
          created.length === 1
            ? '1 caso añadido.'
            : `${created.length} casos añadidos.`,
        )
        setPreview(null)
        refresh()
      },
      onError,
    },
  })

  const selectFile = () => fileInput.current?.click()
  const showRejected = !readOnly && !importing && rejected !== null

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Casos de prueba</h2>
        {importing ? (
          <p className="mt-1 text-sm text-muted-foreground">
            El archivo es válido. Indica qué casos son públicos antes de
            añadirlos.
          </p>
        ) : (
          showRejected && (
            <p className="mt-1 text-sm text-muted-foreground">
              Si algún caso no es válido, se rechaza el archivo completo.
            </p>
          )
        )}
      </div>

      {lockedNotice && (
        <Alert className="border-warning-border bg-warning-soft text-warning-text">
          <Lock />
          <AlertDescription className="text-current">
            {lockedNotice}
          </AlertDescription>
        </Alert>
      )}

      {!readOnly && (
        <input
          ref={fileInput}
          type="file"
          accept=".zip,application/zip"
          aria-label="Archivo ZIP de casos"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) {
              if (file.size > MAX_CASES_ARCHIVE_BYTES) {
                setPreview(null)
                setRejected({
                  fileName: file.name,
                  errors: [{ file: null, code: 'archive_too_large' }],
                })
                return
              }
              upload.mutate({ activityId, data: { file } })
            }
          }}
        />
      )}

      {listQuery.isError ? (
        <LoadError
          message="No se pudieron cargar los casos de prueba."
          onRetry={() => listQuery.refetch()}
        />
      ) : listQuery.isPending ? (
        <Skeleton
          className="h-32 w-full"
          role="status"
          aria-label="Cargando casos de prueba"
        />
      ) : importing ? (
        <ImportPreview
          fileName={preview.fileName}
          cases={preview.cases}
          firstNumber={cases.length + 1}
          busy={confirm.isPending}
          onChange={(changed) => setPreview({ ...preview, cases: changed })}
          onDiscard={() => setPreview(null)}
        />
      ) : showRejected ? (
        <ImportRejected
          fileName={rejected.fileName}
          errors={rejected.errors}
          busy={upload.isPending}
          onSelectAnother={selectFile}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {cases.length > 0
                ? `${casesLabel(cases.length)}, ${publicCasesLabel(cases)}`
                : 'La actividad no tiene casos de prueba.'}
            </p>
            {!readOnly && (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  disabled={upload.isPending}
                  onClick={selectFile}
                >
                  <Upload /> Importar casos
                </Button>
                <Button onClick={() => setEditing('new')}>
                  <Plus /> Añadir caso
                </Button>
              </div>
            )}
          </div>
          {cases.length > 0 && (
            <TestCasesTable
              cases={cases}
              onVisibilityChange={
                readOnly
                  ? undefined
                  : (testCase, is_public) =>
                      toggle.mutate({
                        activityId,
                        caseId: testCase.id,
                        data: { is_public },
                      })
              }
              actions={
                readOnly
                  ? undefined
                  : (testCase, number) => (
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-muted-foreground"
                          aria-label={`Editar caso ${number}`}
                          onClick={() => setEditing({ testCase, number })}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-destructive hover:bg-destructive-soft"
                          aria-label={`Eliminar caso ${number}`}
                          onClick={() => setDeleting({ testCase, number })}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    )
              }
            />
          )}
        </>
      )}

      {!readOnly && !importing && (
        <p className="text-xs text-muted-foreground">
          Para importar, crea un ZIP con una pareja de archivos por caso:{' '}
          <code>1.in</code> con la entrada y <code>1.out</code> con la salida
          esperada.{' '}
          <a
            href="/ejemplo-casos.zip"
            download="ejemplo-casos.zip"
            className="font-medium text-primary underline underline-offset-3"
          >
            Descargar ejemplo
          </a>
        </p>
      )}

      {listQuery.isSuccess && !importing && !showRejected && (
        <ReferenceSolution
          activityId={activityId}
          language={language}
          hasCases={cases.length > 0}
          canValidate={canValidate}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-xs text-muted-foreground">{statusText}</p>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            disabled={confirm.isPending}
            onClick={() => {
              if (importing) setPreview(null)
              else if (showRejected) setRejected(null)
              else onBack()
            }}
          >
            <ArrowLeft /> Anterior
          </Button>
          {importing ? (
            <Button
              disabled={confirm.isPending}
              onClick={() =>
                confirm.mutate({ activityId, data: { cases: preview.cases } })
              }
            >
              Añadir {casesLabel(preview.cases.length)}
            </Button>
          ) : (
            <Button onClick={onNext}>Siguiente</Button>
          )}
        </div>
      </div>

      {editing && !readOnly && (
        <TestCaseDialog
          activityId={activityId}
          number={editing === 'new' ? cases.length + 1 : editing.number}
          testCase={editing === 'new' ? undefined : editing.testCase}
          onClose={() => setEditing(null)}
          onSaved={() => {
            toast.success(
              editing === 'new' ? 'Caso añadido.' : 'Caso guardado.',
            )
            setEditing(null)
            refresh()
          }}
          onFailed={refresh}
        />
      )}

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && !remove.isPending && setDeleting(null)}
      >
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>
              ¿Eliminar el caso {deleting?.number}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Los casos siguientes cambiarán
              de número.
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
                deleting &&
                remove.mutate({ activityId, caseId: deleting.testCase.id })
              }
            >
              Eliminar caso
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
