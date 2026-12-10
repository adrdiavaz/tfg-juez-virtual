import { Link } from '@tanstack/react-router'
import { Info } from 'lucide-react'
import { authCardClass, invalidLinkContent } from '@/constants/auth'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

export function InvalidLink({
  kind,
}: {
  kind: keyof typeof invalidLinkContent
}) {
  const { description, hint, to, action } = invalidLinkContent[kind]
  return (
    <div className={authCardClass}>
      <div className="flex flex-col gap-2">
        <h1 className="text-title font-bold">Enlace no válido</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <Alert className="border-primary/30 bg-primary-soft text-primary">
        <Info />
        <AlertDescription className="text-current">{hint}</AlertDescription>
      </Alert>
      <Button render={<Link to={to} />}>{action}</Button>
    </div>
  )
}
