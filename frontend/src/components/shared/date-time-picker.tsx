import { Calendar as CalendarIcon, Lock } from 'lucide-react'
import { useState } from 'react'
import { es } from 'react-day-picker/locale'
import { Calendar } from '@/components/ui/calendar'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'

type Props = {
  id: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  invalid?: boolean
  disablePastDates?: boolean
  placeholder?: string
}

const pad = (n: number) => String(n).padStart(2, '0')

function parseLocal(value: string): { date?: Date; time: string } {
  if (!value) return { date: undefined, time: '10:00' }
  const [datePart, timePart = '10:00'] = value.split('T')
  const [y, m, d] = datePart.split('-').map(Number)
  if (!y || !m || !d) return { date: undefined, time: '10:00' }
  return {
    date: new Date(y, m - 1, d),
    time: timePart.slice(0, 5) || '10:00',
  }
}

function formatTriggerLabel(date: Date | undefined, time: string): string {
  if (!date) return ''
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}, ${time}`
}

function buildLocalValue(date: Date, time: string): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${time}`
}

export function DateTimePicker({
  id,
  value,
  onChange,
  disabled = false,
  invalid = false,
  disablePastDates = false,
  placeholder = 'Seleccionar fecha y hora',
}: Props) {
  const [open, setOpen] = useState(false)
  const [todayStart] = useState(() => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    return d
  })
  const { date, time } = parseLocal(value)
  const display = formatTriggerLabel(date, time)

  return (
    <Popover open={open && !disabled} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        type="button"
        disabled={disabled}
        aria-invalid={invalid}
        className={cn(
          'flex h-[39px] w-full items-center gap-2.5 rounded-md border border-input bg-card px-3 text-left text-sm text-foreground transition-colors outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground aria-invalid:border-destructive',
          !display && 'text-placeholder',
        )}
      >
        <CalendarIcon
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden
        />
        <span className="flex-1 truncate">{display || placeholder}</span>
        {disabled && (
          <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        )}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-3">
        <Calendar
          mode="single"
          locale={es}
          selected={date}
          defaultMonth={date}
          disabled={disablePastDates ? { before: todayStart } : undefined}
          onSelect={(selected) => {
            if (!selected) return
            onChange(buildLocalValue(selected, time))
          }}
        />
        <div className="flex items-center justify-between gap-3 border-t pt-2.5">
          <Label
            htmlFor={`${id}-time`}
            className="text-xs text-muted-foreground"
          >
            Hora
          </Label>
          <Input
            id={`${id}-time`}
            type="time"
            value={time}
            onChange={(event) => {
              const nextTime = event.target.value
              if (!nextTime) return
              const targetDate = date ?? new Date()
              onChange(buildLocalValue(targetDate, nextTime))
            }}
            className="h-8 w-24 px-2.5 py-0 text-center tabular-nums [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-date-and-time-value]:text-center"
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}
