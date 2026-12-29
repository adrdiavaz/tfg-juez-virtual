import { CircleAlert, Folder, Upload } from 'lucide-react'
import type { ArchiveError, TestCaseIn } from '@/api/generated/model'
import { TestCasesTable } from '@/components/activities/test-cases-table'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { countLabel } from '@/utils/labels'
import { archiveErrorMessage } from '@/utils/test-cases'

export function ImportPreview({
  fileName,
  cases,
  firstNumber,
  busy,
  onChange,
  onDiscard,
}: {
  fileName: string
  cases: TestCaseIn[]
  firstNumber: number
  busy: boolean
  onChange: (cases: TestCaseIn[]) => void
  onDiscard: () => void
}) {
  return (
    <>
      <div className="flex items-center gap-3 rounded-[10px] border bg-card px-4 py-3">
        <Folder className="size-5 text-muted-foreground" aria-hidden />
        <div className="min-w-0 leading-tight">
          <div className="truncate font-mono text-sm">{fileName}</div>
          <div className="text-xs text-muted-foreground">
            {countLabel(cases.length, 'caso válido', 'casos válidos')}
          </div>
        </div>
        <Button
          variant="ghost"
          className="ml-auto"
          disabled={busy}
          onClick={onDiscard}
        >
          Descartar
        </Button>
      </div>
      <TestCasesTable
        cases={cases}
        firstNumber={firstNumber}
        onVisibilityChange={(changed, is_public) =>
          onChange(cases.map((c) => (c === changed ? { ...c, is_public } : c)))
        }
      />
      <p className="text-xs text-muted-foreground">
        Los casos se añaden a los que ya tiene la actividad. Los privados no se
        muestran a los estudiantes.
      </p>
    </>
  )
}

export function ImportRejected({
  fileName,
  errors,
  busy,
  onSelectAnother,
}: {
  fileName: string
  errors: ArchiveError[]
  busy: boolean
  onSelectAnother: () => void
}) {
  return (
    <>
      <Alert variant="destructive">
        <CircleAlert />
        <AlertTitle>
          {fileName} rechazado: {countLabel(errors.length, 'error', 'errores')}
        </AlertTitle>
        <AlertDescription>
          No se ha añadido ningún caso. Corrige los errores y vuelve a importar
          el archivo.
        </AlertDescription>
      </Alert>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Elemento</TableHead>
            <TableHead className="w-full">Error</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {errors.map((error, index) => (
            <TableRow key={index}>
              <TableCell className="font-mono">
                {error.file ?? fileName}
              </TableCell>
              <TableCell className="whitespace-normal text-destructive">
                {archiveErrorMessage(error)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Button
        variant="secondary"
        className="w-full"
        disabled={busy}
        onClick={onSelectAnother}
      >
        <Upload /> Seleccionar otro archivo
      </Button>
    </>
  )
}
