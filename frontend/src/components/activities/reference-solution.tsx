import { useQueryClient } from '@tanstack/react-query'
import { Play } from 'lucide-react'
import { useRef } from 'react'
import { toast } from 'sonner'
import {
  getGetReferenceSolutionActivitiesActivityIdReferenceSolutionGetQueryKey,
  useGetReferenceSolutionActivitiesActivityIdReferenceSolutionGet,
  useValidateReferenceSolutionActivitiesActivityIdReferenceSolutionPut,
} from '@/api/generated/evaluation/evaluation'
import type { ProgrammingLanguage } from '@/api/generated/model'
import { LoadError } from '@/components/shared/load-error'
import { VerdictBadge } from '@/components/shared/verdict-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  EVALUATION_POLL_MS,
  MAX_SOURCE_BYTES,
  sourceExtensions,
  verdictUi,
} from '@/constants/verdicts'
import { refreshActivities } from '@/services/activities'
import { referenceErrorMessage } from '@/utils/verdicts'

type Props = {
  activityId: number
  language: ProgrammingLanguage
  hasCases: boolean
  canValidate: boolean
}

export function ReferenceSolution({
  activityId,
  language,
  hasCases,
  canValidate,
}: Props) {
  const queryClient = useQueryClient()
  const fileInput = useRef<HTMLInputElement>(null)
  const query = useGetReferenceSolutionActivitiesActivityIdReferenceSolutionGet(
    activityId,
    {
      query: {
        refetchInterval: ({ state: { data } }) =>
          data?.status === 'queued' || data?.status === 'running'
            ? EVALUATION_POLL_MS
            : false,
      },
    },
  )
  const validate =
    useValidateReferenceSolutionActivitiesActivityIdReferenceSolutionPut({
      mutation: {
        onSuccess: (queued) =>
          queryClient.setQueryData(
            getGetReferenceSolutionActivitiesActivityIdReferenceSolutionGetQueryKey(
              activityId,
            ),
            queued,
          ),
        onError: (error) => {
          toast.error(referenceErrorMessage(error, language))
          refreshActivities(queryClient)
        },
      },
    })

  const solution = query.data
  if (query.isPending || (!solution && !query.isError && !canValidate))
    return null

  return (
    <section
      aria-labelledby="reference-title"
      className="space-y-3 rounded-[10px] border bg-background p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="reference-title" className="text-sm font-semibold">
          Validación con solución de referencia (opcional)
        </h3>
        {canValidate && (
          <>
            <input
              ref={fileInput}
              type="file"
              accept={sourceExtensions[language].join(',')}
              aria-label="Archivo de la solución de referencia"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) {
                  if (file.size > MAX_SOURCE_BYTES) {
                    toast.error('La solución no puede superar 256 KiB.')
                    return
                  }
                  validate.mutate({ activityId, data: { file } })
                }
              }}
            />
            <Button
              variant="secondary"
              className="h-7 px-2.5 text-[13px]"
              disabled={!hasCases || validate.isPending}
              onClick={() => fileInput.current?.click()}
            >
              <Play /> {solution ? 'Validar otra solución' : 'Validar solución'}
            </Button>
          </>
        )}
      </div>

      {query.isError ? (
        <LoadError
          message="No se pudo cargar la solución de referencia."
          onRetry={() => query.refetch()}
        />
      ) : (
        solution && (
          <>
            <div
              role="status"
              className="flex flex-wrap items-center gap-3 text-sm"
            >
              <span className="min-w-0 font-semibold break-all">
                {solution.filename}
              </span>
              {solution.status === 'finished' && (
                <span className="text-muted-foreground">Veredicto global</span>
              )}
              <VerdictBadge
                status={solution.status}
                verdict={solution.verdict}
              />
            </div>
            {solution.outdated && (
              <p className="text-sm text-warning-text">
                Los casos, el lenguaje o los límites han cambiado después de
                esta validación, así que su resultado puede no ser válido.
              </p>
            )}
            {solution.status === 'failed' && (
              <p className="text-sm text-muted-foreground">
                No se pudo evaluar la solución por un problema del servicio.
                Vuelve a intentarlo más tarde.
              </p>
            )}
            {solution.compile_output && (
              <pre
                tabIndex={0}
                aria-label="Mensaje del compilador"
                className="max-h-64 overflow-auto rounded-md border bg-card p-3 font-mono text-xs"
              >
                {solution.compile_output}
              </pre>
            )}
            {solution.executions.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {solution.executions.map(({ position, verdict }) => {
                  const ui = verdictUi[verdict]
                  return (
                    <li key={position}>
                      <Badge
                        variant={ui.variant}
                        className="flex-col items-start px-3 py-2 font-semibold"
                      >
                        <span>Caso {position}</span>
                        <span className="flex items-center gap-1.5 text-sm">
                          <ui.icon className="size-3" aria-hidden /> {ui.label}
                        </span>
                      </Badge>
                    </li>
                  )
                })}
              </ul>
            )}
          </>
        )
      )}

      <p className="text-xs text-muted-foreground">
        {canValidate && !hasCases
          ? 'Añade algún caso de prueba para poder validar una solución.'
          : 'Solo lo ve el profesorado. No es una entrega y no impide asignar la actividad.'}
        {canValidate &&
          language === 'java' &&
          ' La clase principal debe llamarse Main.'}
      </p>
    </section>
  )
}
