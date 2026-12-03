import { Link } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  CircleAlert,
  CircleCheck,
  Download,
  FileUp,
  Mail,
} from 'lucide-react'
import { useRef, useState } from 'react'
import type { CsvError, ImportSummary } from '@/api/generated/model'
import {
  getListStudentsStudentsGetQueryKey,
  useImportStudentsStudentsImportPost,
} from '@/api/generated/students/students'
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
import { fullName } from '@/lib/accounts'

const fieldLabels: Record<string, string> = {
  identifier: 'identificador',
  first_name: 'nombre',
  last_name: 'apellidos',
  email: 'correo',
}

const errorMessage = (error: CsvError) => {
  const field = (error.field && fieldLabels[error.field]) ?? 'dato'
  switch (error.code) {
    case 'too_large':
      return 'El archivo supera el tamaño máximo de 1 MiB.'
    case 'not_utf8':
      return 'El archivo no está codificado en UTF-8.'
    case 'empty':
      return 'El archivo no contiene ningún alumno.'
    case 'bad_header':
      return 'La primera línea debe ser: identificador, nombre, apellidos, correo.'
    case 'too_many_rows':
      return 'El archivo supera el máximo de 500 filas.'
    case 'bad_columns':
      return 'La fila no tiene las 4 columnas esperadas.'
    case 'required':
      return `Falta el ${field}.`
    case 'too_long':
      return `El ${field} supera los 255 caracteres.`
    case 'invalid_email':
      return 'El correo no es válido.'
    case 'duplicate_in_file':
      return `El ${field} está repetido en el archivo.`
    case 'identifier_taken':
      return 'El identificador ya pertenece a otra cuenta.'
    case 'email_taken':
      return 'El correo ya pertenece a otra cuenta.'
    default:
      return `El ${field} no es válido.`
  }
}

const csvErrors = (error: unknown): CsvError[] | null => {
  const detail = (error as { response?: { data?: { detail?: unknown } } })
    ?.response?.data?.detail as
    { code?: string; errors?: CsvError[] } | undefined
  return detail?.code === 'invalid_csv' ? (detail.errors ?? []) : null
}

function Summary({
  summary,
  onAnother,
}: {
  summary: ImportSummary
  onAnother: () => void
}) {
  return (
    <div className="flex flex-col gap-4">
      <Alert className="border-success-border bg-success-soft text-success-text">
        <CircleCheck />
        <AlertTitle>Importación completada</AlertTitle>
        <AlertDescription className="text-current">
          {summary.created.length === 1
            ? '1 cuenta creada'
            : `${summary.created.length} cuentas creadas`}
          {summary.existing.length > 0 &&
            ` · ${summary.existing.length} alumnos ya existían y no se han modificado`}
          .
        </AlertDescription>
      </Alert>
      {summary.invitation_not_sent.length > 0 && (
        <Alert className="border-warning-border bg-warning-soft text-warning-text">
          <Mail />
          <AlertTitle>Invitaciones sin enviar</AlertTitle>
          <AlertDescription className="text-current">
            No se ha podido enviar la invitación a:{' '}
            {summary.invitation_not_sent
              .map((student) => `${fullName(student)} (${student.identifier})`)
              .join(', ')}
            . Puedes reenviarla desde el listado.
          </AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap gap-2">
        <Button render={<Link to="/teacher/students" />}>
          <ArrowLeft /> Volver a alumnos
        </Button>
        <Button variant="secondary" onClick={onAnother}>
          Importar otro archivo
        </Button>
      </div>
    </div>
  )
}

function Rejected({ errors }: { errors: CsvError[] }) {
  return (
    <div className="flex flex-col gap-3">
      <Alert variant="destructive" className="bg-destructive-soft">
        <CircleAlert />
        <AlertTitle>Archivo rechazado</AlertTitle>
        <AlertDescription className="text-current">
          No se ha creado ninguna cuenta. Corrige los {errors.length} errores y
          vuelve a subir el archivo.
        </AlertDescription>
      </Alert>
      <div className="overflow-hidden rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="px-5">Fila</TableHead>
              <TableHead>Alumno</TableHead>
              <TableHead className="px-5">Problema</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {errors.map((error, index) => (
              <TableRow key={index}>
                <TableCell className="px-5">{error.row ?? '—'}</TableCell>
                <TableCell className="text-muted-foreground">
                  {[error.identifier, error.email]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </TableCell>
                <TableCell className="px-5 whitespace-normal">
                  {errorMessage(error)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

export function ImportStudentsPage() {
  const queryClient = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [errors, setErrors] = useState<CsvError[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [summary, setSummary] = useState<ImportSummary | null>(null)

  const importCsv = useImportStudentsStudentsImportPost({
    mutation: {
      onSuccess: (result) => {
        setSummary(result)
        queryClient.invalidateQueries({
          queryKey: getListStudentsStudentsGetQueryKey(),
        })
      },
      onError: (error) => {
        const rejected = csvErrors(error)
        setErrors(rejected)
        setFailed(rejected === null)
      },
    },
  })

  const reset = () => {
    setSummary(null)
    setFile(null)
    setErrors(null)
    setFailed(false)
  }

  return (
    <div className="flex max-w-[860px] flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold">Importar alumnos</h1>
        <p className="text-sm text-muted-foreground">
          Registra varios alumnos a la vez con un archivo CSV. Si alguna fila es
          incorrecta, no se crea ninguna cuenta.
        </p>
      </div>

      {summary ? (
        <Summary summary={summary} onAnother={reset} />
      ) : (
        <>
          {failed && (
            <Alert variant="destructive" className="bg-destructive-soft">
              <CircleAlert />
              <AlertDescription className="text-current">
                No se pudo importar el archivo. Inténtalo de nuevo más tarde.
              </AlertDescription>
            </Alert>
          )}
          {errors && <Rejected errors={errors} />}

          <div className="flex flex-col gap-4 rounded-xl border bg-card p-5">
            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={input}
                type="file"
                accept=".csv,text/csv"
                aria-label="Archivo CSV"
                className="sr-only"
                onChange={(event) => {
                  setFile(event.target.files?.[0] ?? null)
                  setErrors(null)
                  setFailed(false)
                }}
              />
              <Button
                variant="secondary"
                onClick={() => input.current?.click()}
              >
                <FileUp /> Elegir archivo
              </Button>
              <span className="text-sm text-muted-foreground">
                {file?.name ?? 'Ningún archivo seleccionado'}
              </span>
            </div>
            <div>
              <Button
                disabled={!file || importCsv.isPending}
                onClick={() => file && importCsv.mutate({ data: { file } })}
              >
                Importar alumnos
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-xl border bg-card p-5 text-sm">
            <h2 className="font-semibold">Formato del archivo</h2>
            <ul className="list-disc pl-5 text-muted-foreground">
              <li>
                Una fila por alumno, con la cabecera{' '}
                <code>identificador,nombre,apellidos,correo</code>.
              </li>
              <li>
                Codificación UTF-8. El separador puede ser coma o punto y coma.
              </li>
              <li>Máximo 500 alumnos y 1 MiB por archivo.</li>
              <li>
                Los alumnos que ya tienen cuenta no se modifican. Las cuentas
                nuevas quedan pendientes de activación y reciben una invitación
                por correo.
              </li>
            </ul>
            <div className="pt-1">
              <Button
                variant="secondary"
                render={
                  <a
                    href="/plantilla-alumnos.csv"
                    download="plantilla-alumnos.csv"
                  />
                }
                nativeButton={false}
              >
                <Download /> Descargar plantilla
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
