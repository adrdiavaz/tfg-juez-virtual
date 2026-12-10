import type { CsvError } from '@/api/generated/model'
import { csvFieldLabels } from '@/constants/students'

export const csvErrorMessage = (error: CsvError) => {
  const field = (error.field && csvFieldLabels[error.field]) ?? 'dato'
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

export const csvErrors = (error: unknown): CsvError[] | null => {
  const detail = (error as { response?: { data?: { detail?: unknown } } })
    ?.response?.data?.detail as
    { code?: string; errors?: CsvError[] } | undefined
  return detail?.code === 'invalid_csv' ? (detail.errors ?? []) : null
}
