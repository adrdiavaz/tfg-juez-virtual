import { CodeXml } from 'lucide-react'

export function LoginHero() {
  return (
    <div className="hidden flex-col justify-between bg-primary p-14 text-primary-foreground md:flex md:w-140">
      <div className="flex items-center gap-3 text-xl font-bold">
        <span className="flex size-10 items-center justify-center rounded-lg bg-card text-primary">
          <CodeXml className="size-5" />
        </span>
        Juez virtual
      </div>
      <div className="flex flex-col gap-4">
        <h2 className="text-[40px] leading-[1.15] font-bold">
          Practica, entrega y consulta el resultado de tus soluciones.
        </h2>
        <p className="text-brand-panel-foreground">
          Plataforma de evaluación automática de actividades de programación.
        </p>
      </div>
      <div />
    </div>
  )
}
