import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/_app/student/')({
  component: () => <h1 className="text-title font-bold">Inicio</h1>,
})
