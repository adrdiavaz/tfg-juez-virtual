import { ArrowLeft, ArrowRight, Info } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

type Props = {
  title: string
  description: string
  notice: string
  statusText: string
  onBack?: () => void
  onNext?: () => void
}

export function PlaceholderStep({
  title,
  description,
  notice,
  statusText,
  onBack,
  onNext,
}: Props) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>

      <Alert>
        <Info />
        <AlertDescription>{notice}</AlertDescription>
      </Alert>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-xs text-muted-foreground">{statusText}</p>
        <div className="flex items-center gap-2">
          {onBack && (
            <Button type="button" variant="secondary" onClick={onBack}>
              <ArrowLeft /> Anterior
            </Button>
          )}
          {onNext && (
            <Button type="button" onClick={onNext}>
              Siguiente <ArrowRight />
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
