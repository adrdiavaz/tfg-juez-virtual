import { CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

export function LoadError({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void
}) {
  return (
    <Alert variant="destructive" className="bg-destructive-soft">
      <CircleAlert />
      <AlertDescription className="flex items-center justify-between gap-3 text-current">
        {message}
        <Button variant="secondary" className="h-7 px-2.5" onClick={onRetry}>
          Reintentar
        </Button>
      </AlertDescription>
    </Alert>
  )
}
