import { z } from 'zod'
import { MAX_CASE_TEXT_LENGTH } from '@/constants/test-cases'

const encoder = new TextEncoder()

const caseText = z
  .string()
  .refine(
    (value) => encoder.encode(value).length <= MAX_CASE_TEXT_LENGTH,
    'No puede superar 1 MiB.',
  )
  .refine(
    (value) => !value.includes('\0'),
    'No puede contener caracteres nulos.',
  )

export const testCaseSchema = z.object({
  input: caseText,
  expected_output: caseText.refine(
    (value) => value.trim() !== '',
    'Introduce la salida esperada.',
  ),
  is_public: z.boolean(),
})

export type TestCaseValues = z.infer<typeof testCaseSchema>
