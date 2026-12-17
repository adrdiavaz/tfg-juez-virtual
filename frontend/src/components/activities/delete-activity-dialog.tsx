import { TriangleAlert } from 'lucide-react'
import type { ActivitySummary } from '@/api/generated/model'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { submissionsLabel } from '@/utils/activities'

type Props = {
  activity: ActivitySummary | null
  busy: boolean
  onClose: () => void
  onConfirm: (activity: ActivitySummary) => void
}

export function DeleteActivityDialog({
  activity,
  busy,
  onClose,
  onConfirm,
}: Props) {
  const hasSubmissions = (activity?.submission_count ?? 0) > 0

  return (
    <AlertDialog
      open={!!activity}
      onOpenChange={(open) => !open && !busy && onClose()}
    >
      <AlertDialogContent className="sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>¿Eliminar {activity?.title}?</AlertDialogTitle>
          {activity && !hasSubmissions && (
            <AlertDialogDescription>
              Se eliminará la actividad de forma permanente. Esta acción no se
              puede deshacer.
            </AlertDialogDescription>
          )}
        </AlertDialogHeader>
        {activity && hasSubmissions && (
          <Alert className="border-warning-border bg-warning-soft text-warning-text">
            <TriangleAlert />
            <AlertDescription className="text-current">
              {activity.title} tiene{' '}
              {submissionsLabel(activity.submission_count)}, así que se retirará
              en lugar de eliminarse: dejará de admitir entregas y se
              conservarán sus entregas y resultados, que los estudiantes podrán
              seguir consultando.
            </AlertDescription>
          </Alert>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={busy}
            onClick={() => activity && onConfirm(activity)}
          >
            {hasSubmissions ? 'Retirar actividad' : 'Eliminar actividad'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
