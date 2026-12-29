import { isAxiosError } from 'axios'
import { apiErrorCode } from '@/api/errors'
import type {
  ArchiveError,
  ArchiveRejected,
  TestCaseIn,
} from '@/api/generated/model'
import { countLabel } from '@/utils/labels'

const PREVIEW_LINES = 2
const PREVIEW_LENGTH = 40

export const casesLabel = (count: number) => countLabel(count, 'caso', 'casos')

export const publicCasesLabel = (cases: TestCaseIn[]) =>
  countLabel(
    cases.filter((testCase) => testCase.is_public).length,
    'público',
    'públicos',
  )

export const casePreview = (text: string) => {
  const content = text.trimEnd()
  const lines = content.split('\n', PREVIEW_LINES + 1)
  const preview = lines
    .slice(0, PREVIEW_LINES)
    .map((line) => line.trimEnd())
    .join(' · ')
  return lines.length > PREVIEW_LINES || preview.length > PREVIEW_LENGTH
    ? `${preview.slice(0, PREVIEW_LENGTH)} …`
    : preview
}

export const testCaseErrorMessage = (error: unknown) => {
  switch (apiErrorCode(error)) {
    case 'activity_has_submissions':
      return 'La actividad ya tiene entregas y sus casos no se pueden modificar.'
    case 'exam_already_opened':
      return 'El examen ya se ha abierto y sus casos no se pueden modificar.'
    case 'activity_retired':
      return 'La actividad está retirada y no admite cambios.'
    case 'too_many_cases':
      return 'Una actividad admite 100 casos como máximo.'
    case 'cases_too_large':
      return 'Los casos de una actividad no pueden superar 10 MiB en total.'
    case 'test_case_not_found':
      return 'El caso ya no existe.'
    default:
      return 'No se pudieron guardar los cambios. Inténtalo de nuevo.'
  }
}

export const archiveErrors = (error: unknown): ArchiveError[] | null => {
  const detail = isAxiosError<Partial<ArchiveRejected>>(error)
    ? error.response?.data?.detail
    : undefined
  return detail?.code === 'invalid_archive' ? detail.errors : null
}

export const archiveErrorMessage = ({ file, code }: ArchiveError) => {
  switch (code) {
    case 'missing_output':
      return `Falta la salida esperada ${file?.replace(/\.in$/i, '.out')}`
    case 'missing_input':
      return 'No tiene una entrada asociada'
    case 'unexpected_file':
      return 'Solo se admiten archivos .in y .out'
    case 'duplicated':
      return 'Está repetido en el archivo'
    case 'not_utf8':
      return 'No es un texto codificado en UTF-8'
    case 'too_large':
      return 'Supera el tamaño máximo de 1 MiB'
    case 'blank_output':
      return 'La salida esperada está vacía'
    case 'encrypted':
      return 'Está protegido con contraseña'
    case 'archive_too_large':
      return 'Supera el tamaño máximo de 10 MiB'
    case 'not_zip':
      return 'No es un archivo ZIP válido'
    case 'empty':
      return 'No contiene ningún caso'
    case 'too_many_cases':
      return 'Contiene más de 100 casos'
    default:
      return 'Está dañado y no se puede leer'
  }
}
