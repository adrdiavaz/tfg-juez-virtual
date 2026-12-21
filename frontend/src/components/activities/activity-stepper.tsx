import { Check, UserPlus } from 'lucide-react'
import { useId } from 'react'
import { ACTIVITY_STEPS } from '@/constants/activities'
import { cn } from '@/lib/utils'
import type { ActivityStep } from '@/types/activities'

type Props = {
  current: ActivityStep
  completed: Set<ActivityStep>
  canNavigate: (step: ActivityStep) => boolean
  onSelect: (step: ActivityStep) => void
  collaboratorsHint?: string
}

export function ActivityStepper({
  current,
  completed,
  canNavigate,
  onSelect,
  collaboratorsHint,
}: Props) {
  const collaboratorsEnabled = canNavigate('collaborators')
  const hintId = useId()
  return (
    <aside
      aria-label="Pasos de la actividad"
      className="w-full shrink-0 md:w-60"
    >
      <ol className="flex flex-wrap gap-1.5 md:flex-col md:gap-1">
        {ACTIVITY_STEPS.map((step) => {
          const isCurrent = current === step.id
          const isDone = completed.has(step.id) && !isCurrent
          const enabled = canNavigate(step.id)
          return (
            <li key={step.id}>
              <button
                type="button"
                disabled={!enabled}
                aria-current={isCurrent ? 'step' : undefined}
                onClick={() => onSelect(step.id)}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                  isCurrent
                    ? 'border-border bg-card font-semibold text-foreground shadow-2xs'
                    : 'border-transparent font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                  !enabled &&
                    'cursor-not-allowed opacity-50 hover:bg-transparent',
                )}
              >
                <span
                  className={cn(
                    'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                    isDone
                      ? 'bg-success text-primary-foreground'
                      : isCurrent
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-step-idle text-muted-foreground',
                  )}
                >
                  {isDone ? (
                    <Check className="size-3.5" aria-hidden />
                  ) : (
                    step.number
                  )}
                </span>
                <span>{step.label}</span>
              </button>
            </li>
          )
        })}
      </ol>
      <div className="my-3 hidden border-t md:block" />
      <button
        type="button"
        disabled={!collaboratorsEnabled}
        aria-describedby={
          !collaboratorsEnabled && collaboratorsHint ? hintId : undefined
        }
        aria-current={current === 'collaborators' ? 'step' : undefined}
        onClick={() => onSelect('collaborators')}
        className={cn(
          'mt-2 flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:mt-0',
          current === 'collaborators'
            ? 'border-border bg-card font-semibold text-foreground shadow-2xs'
            : 'border-transparent font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground',
          !collaboratorsEnabled &&
            'cursor-not-allowed opacity-50 hover:bg-transparent',
        )}
      >
        <UserPlus
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden
        />
        <span>Colaboradores</span>
      </button>
      {!collaboratorsEnabled && collaboratorsHint && (
        <p id={hintId} className="mt-1 px-3 text-xs text-muted-foreground">
          {collaboratorsHint}
        </p>
      )}
    </aside>
  )
}
