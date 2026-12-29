import { apiErrorCode } from '@/api/errors'
import type { ProgrammingLanguage } from '@/api/generated/model'
import { languageLabels } from '@/constants/activities'
import { sourceExtensions } from '@/constants/verdicts'

export const referenceErrorMessage = (
  error: unknown,
  language: ProgrammingLanguage,
) => {
  switch (apiErrorCode(error)) {
    case 'wrong_extension':
      return `La solución debe ser un archivo de ${languageLabels[language]} (${sourceExtensions[language].join(', ')}).`
    case 'source_too_large':
      return 'La solución no puede superar 256 KiB.'
    case 'source_not_utf8':
      return 'La solución debe ser un texto codificado en UTF-8.'
    case 'source_empty':
      return 'El archivo está vacío.'
    case 'no_test_cases':
      return 'Añade algún caso de prueba antes de validar la solución.'
    case 'activity_has_submissions':
      return 'La actividad ya tiene entregas y no admite otra validación.'
    case 'activity_retired':
      return 'La actividad está retirada y no admite cambios.'
    default:
      return 'No se pudo enviar la solución. Inténtalo de nuevo.'
  }
}
