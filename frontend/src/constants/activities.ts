import {
  BookOpen,
  Calendar,
  Lock,
  Play,
  Power,
  Timer,
  type LucideIcon,
} from 'lucide-react'
import type {
  ActivityModality,
  ActivityMode,
  ActivityRole,
  ActivityStatus,
  ProgrammingLanguage,
} from '@/api/generated/model'
import type { ActivityStep, ModeFilter, StatusFilter } from '@/types/activities'

export const DEFAULT_TIME_LIMIT_SECONDS = 1
export const MIN_TIME_LIMIT_SECONDS = 1
export const MAX_TIME_LIMIT_SECONDS = 30

export const DEFAULT_MEMORY_LIMIT_MB = 256
export const MIN_MEMORY_LIMIT_MB = 16
export const MAX_MEMORY_LIMIT_MB = 1024

export const modeUi: Record<
  ActivityMode,
  {
    label: string
    description: string
    variant: 'study' | 'warning'
    icon: LucideIcon
  }
> = {
  study: {
    label: 'Estudio',
    description: 'Sin límite de intentos.',
    variant: 'study',
    icon: BookOpen,
  },
  exam: {
    label: 'Examen',
    description: 'Solo admite entregas entre la apertura y el cierre.',
    variant: 'warning',
    icon: Timer,
  },
}

export const modalityUi: Record<
  ActivityModality,
  {
    label: string
    description: string
  }
> = {
  individual: {
    label: 'Individual',
    description: 'Cada estudiante entrega y se evalúa por separado.',
  },
  team: {
    label: 'Por equipos',
    description: 'Los equipos se forman al asignar la actividad.',
  },
}

export const statusUi: Record<
  ActivityStatus,
  {
    label: string
    variant: 'success' | 'primary' | 'neutral'
    icon: LucideIcon
  }
> = {
  open: { label: 'Abierta', variant: 'success', icon: Play },
  upcoming: { label: 'Próxima', variant: 'primary', icon: Calendar },
  closed: { label: 'Cerrada', variant: 'neutral', icon: Lock },
  retired: { label: 'Retirada', variant: 'neutral', icon: Power },
}

export const roleLabels: Record<ActivityRole, string> = {
  owner: 'Responsable',
  collaborator: 'Colaborador',
}

export const languageLabels: Record<ProgrammingLanguage, string> = {
  python: 'Python',
  java: 'Java',
  c: 'C',
  cpp: 'C++',
}

export const modeFilterLabels: Record<ModeFilter, string> = {
  all: 'Todos los modos',
  study: modeUi.study.label,
  exam: modeUi.exam.label,
}

export const statusFilterLabels: Record<StatusFilter, string> = {
  all: 'Todos los estados',
  open: statusUi.open.label,
  upcoming: statusUi.upcoming.label,
  closed: statusUi.closed.label,
  retired: statusUi.retired.label,
}

export const ACTIVITY_STEPS: {
  id: Exclude<ActivityStep, 'collaborators'>
  number: number
  label: string
}[] = [
  { id: 'general', number: 1, label: 'Información general' },
  { id: 'availability', number: 2, label: 'Modo y disponibilidad' },
  { id: 'evaluation', number: 3, label: 'Evaluación' },
  { id: 'tests', number: 4, label: 'Casos de prueba' },
  { id: 'participants', number: 5, label: 'Participantes' },
  { id: 'review', number: 6, label: 'Revisión' },
]
