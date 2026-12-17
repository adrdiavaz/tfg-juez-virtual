import { z } from 'zod'
import type {
  ActivityModality,
  ActivityMode,
  ActivityStatus,
  ProgrammingLanguage,
} from '@/api/generated/model'
import {
  DEFAULT_MEMORY_LIMIT_MB,
  DEFAULT_TIME_LIMIT_SECONDS,
  MAX_MEMORY_LIMIT_MB,
  MAX_TIME_LIMIT_SECONDS,
  MIN_MEMORY_LIMIT_MB,
  MIN_TIME_LIMIT_SECONDS,
} from '@/constants/activities'

export type ModeFilter = 'all' | ActivityMode
export type StatusFilter = 'all' | ActivityStatus

export const activitySteps = [
  'general',
  'availability',
  'evaluation',
  'tests',
  'participants',
  'review',
  'collaborators',
] as const

export type ActivityStep = (typeof activitySteps)[number]

export const activitiesSearchSchema = z.object({
  page: z.number().int().min(1).optional().catch(undefined),
  q: z.string().optional().catch(undefined),
  mode: z.enum(['study', 'exam']).optional().catch(undefined),
  status: z
    .enum(['open', 'upcoming', 'closed', 'retired'])
    .optional()
    .catch(undefined),
  subject: z.number().int().min(1).optional().catch(undefined),
  group: z.number().int().min(1).optional().catch(undefined),
})

export const activityStepSearchSchema = z.object({
  step: z.enum(activitySteps).optional().catch(undefined),
})

export const generalInfoSchema = z.object({
  subject_id: z
    .number({ error: 'Selecciona una asignatura.' })
    .int()
    .min(1, 'Selecciona una asignatura.'),
  title: z
    .string()
    .trim()
    .min(1, 'Introduce el título de la actividad.')
    .max(200, 'El título no puede superar los 200 caracteres.'),
  statement: z
    .string()
    .trim()
    .min(1, 'Introduce el enunciado de la actividad.')
    .max(20_000, 'El enunciado no puede superar los 20 000 caracteres.'),
})

export type GeneralInfoValues = z.infer<typeof generalInfoSchema>

export const availabilitySchema = z
  .object({
    mode: z.enum(['study', 'exam']),
    modality: z.enum(['individual', 'team']),
    opens_at: z.string(),
    closes_at: z.string(),
  })
  .superRefine((data, ctx) => {
    if (data.mode !== 'exam') return
    const openMs = Date.parse(data.opens_at)
    const closeMs = Date.parse(data.closes_at)
    if (!data.opens_at || Number.isNaN(openMs)) {
      ctx.addIssue({
        code: 'custom',
        path: ['opens_at'],
        message: 'Introduce la fecha y hora de apertura.',
      })
    } else if (openMs <= Date.now()) {
      ctx.addIssue({
        code: 'custom',
        path: ['opens_at'],
        message: 'La apertura debe ser posterior a la hora actual.',
      })
    }
    if (!data.closes_at || Number.isNaN(closeMs)) {
      ctx.addIssue({
        code: 'custom',
        path: ['closes_at'],
        message: 'Introduce la fecha y hora de cierre.',
      })
      return
    }
    if (!Number.isNaN(openMs) && closeMs <= openMs) {
      ctx.addIssue({
        code: 'custom',
        path: ['closes_at'],
        message: 'El cierre debe ser posterior a la apertura.',
      })
    }
  })

export type AvailabilityValues = z.infer<typeof availabilitySchema>

export const evaluationSchema = z.object({
  language: z.enum(['python', 'java', 'c', 'cpp']),
  time_limit_seconds: z
    .number({ error: 'Introduce un límite de tiempo válido.' })
    .int('El tiempo debe ser un número entero.')
    .min(
      MIN_TIME_LIMIT_SECONDS,
      `El tiempo mínimo es ${MIN_TIME_LIMIT_SECONDS} s.`,
    )
    .max(
      MAX_TIME_LIMIT_SECONDS,
      `El tiempo máximo es ${MAX_TIME_LIMIT_SECONDS} s.`,
    ),
  memory_limit_mb: z
    .number({ error: 'Introduce un límite de memoria válido.' })
    .int('La memoria debe ser un número entero.')
    .min(MIN_MEMORY_LIMIT_MB, `La memoria mínima es ${MIN_MEMORY_LIMIT_MB} MB.`)
    .max(
      MAX_MEMORY_LIMIT_MB,
      `La memoria máxima es ${MAX_MEMORY_LIMIT_MB} MB.`,
    ),
})

export type EvaluationValues = z.infer<typeof evaluationSchema>

export const extendCloseSchema = z.object({
  closes_at: z
    .string()
    .min(1, 'Introduce la nueva fecha y hora de cierre.')
    .refine(
      (value) => !Number.isNaN(Date.parse(value)),
      'Introduce una fecha válida.',
    ),
})

export type ExtendCloseValues = z.infer<typeof extendCloseSchema>

export type ActivityDraft = {
  subject_id: number | null
  title: string
  statement: string
  mode: ActivityMode
  modality: ActivityModality
  opens_at: string
  closes_at: string
  language: ProgrammingLanguage
  time_limit_seconds: number
  memory_limit_mb: number
  group_ids: number[]
}

export const INITIAL_ACTIVITY_DRAFT: ActivityDraft = {
  subject_id: null,
  title: '',
  statement: '',
  mode: 'study',
  modality: 'individual',
  opens_at: '',
  closes_at: '',
  language: 'python',
  time_limit_seconds: DEFAULT_TIME_LIMIT_SECONDS,
  memory_limit_mb: DEFAULT_MEMORY_LIMIT_MB,
  group_ids: [],
}
