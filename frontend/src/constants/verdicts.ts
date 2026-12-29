import {
  CircleAlert,
  CircleCheckBig,
  CircleX,
  Clock,
  Code,
  Database,
  Download,
  LoaderCircle,
  Terminal,
  type LucideIcon,
} from 'lucide-react'
import type {
  JobStatus,
  ProgrammingLanguage,
  Verdict,
} from '@/api/generated/model'

type VerdictUi = {
  label: string
  variant: 'ok' | 'wa' | 'ce' | 're' | 'tle' | 'mle' | 'pending' | 'error'
  icon: LucideIcon
}

export const verdictUi: Record<Verdict, VerdictUi> = {
  accepted: { label: 'Aceptado', variant: 'ok', icon: CircleCheckBig },
  wrong_answer: {
    label: 'Respuesta incorrecta',
    variant: 'wa',
    icon: CircleX,
  },
  compile_error: { label: 'Error de compilación', variant: 'ce', icon: Code },
  runtime_error: { label: 'Error de ejecución', variant: 're', icon: Terminal },
  time_limit_exceeded: {
    label: 'Tiempo excedido',
    variant: 'tle',
    icon: Clock,
  },
  memory_limit_exceeded: {
    label: 'Memoria excedida',
    variant: 'mle',
    icon: Database,
  },
}

export const pendingUi: Record<Exclude<JobStatus, 'finished'>, VerdictUi> = {
  queued: { label: 'Recibida', variant: 'pending', icon: Download },
  running: { label: 'En evaluación', variant: 'pending', icon: LoaderCircle },
  failed: { label: 'Fallo técnico', variant: 'error', icon: CircleAlert },
}

export const sourceExtensions: Record<ProgrammingLanguage, string[]> = {
  python: ['.py'],
  java: ['.java'],
  c: ['.c'],
  cpp: ['.cpp', '.cc', '.cxx'],
}

export const MAX_SOURCE_BYTES = 256 * 1024

export const EVALUATION_POLL_MS = 1000
