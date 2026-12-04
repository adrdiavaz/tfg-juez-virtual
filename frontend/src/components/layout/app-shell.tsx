import { useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate } from '@tanstack/react-router'
import { ChevronDown, CodeXml, LogOut } from 'lucide-react'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { useLogoutAuthLogoutPost } from '@/api/generated/auth/auth'
import type { Role, UserPublic } from '@/api/generated/model'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { homeByRole, roleLabel } from '@/lib/auth'

type NavItem = {
  to: (typeof homeByRole)[Role] | '/teacher/students'
  label: string
}

const navByRole: Record<Role, NavItem[]> = {
  student: [{ to: '/student', label: 'Inicio' }],
  teacher: [
    { to: '/teacher', label: 'Panel' },
    { to: '/teacher/students', label: 'Alumnos' },
  ],
  admin: [{ to: '/admin/teachers', label: 'Profesores' }],
}

export function AppShell({
  user,
  children,
}: {
  user: UserPublic
  children: ReactNode
}) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const items = navByRole[user.role]
  const current = items
    .filter((item) => pathname.startsWith(item.to))
    .sort((a, b) => b.to.length - a.to.length)[0]
  const logout = useLogoutAuthLogoutPost({
    mutation: {
      onSuccess: () => {
        queryClient.clear()
        navigate({ to: '/login' })
      },
      onError: () =>
        toast.error('No se pudo cerrar la sesión. Inténtalo de nuevo.'),
    },
  })

  return (
    <>
      <header className="border-b bg-card">
        <div className="mx-auto flex h-14 max-w-360 items-center gap-10 px-6 md:px-16">
          <div className="flex items-center gap-2.5 text-base font-bold">
            <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <CodeXml className="size-4.5" />
            </span>
            Juez virtual
          </div>
          <nav aria-label="Navegación" className="flex h-full gap-7">
            {items.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                // el router marca activo por prefijo: solo la entrada más específica
                activeOptions={{ exact: item !== current }}
                className="flex items-center border-b-2 border-transparent text-[15px] font-medium text-muted-foreground aria-[current=page]:border-primary aria-[current=page]:font-semibold aria-[current=page]:text-primary"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <DropdownMenu>
            <DropdownMenuTrigger className="-mr-2 ml-auto flex items-center gap-2.5 rounded-lg p-2 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-muted">
              <Avatar className="size-7">
                <AvatarFallback className="bg-avatar text-xs font-semibold text-primary">
                  {user.username.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="leading-tight">
                <div className="text-[13px] font-semibold">{user.username}</div>
                <div className="text-xs text-muted-foreground">
                  {roleLabel[user.role]}
                </div>
              </div>
              <ChevronDown className="size-4 text-muted-foreground" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-auto min-w-40">
              <DropdownMenuItem
                disabled={logout.isPending}
                onClick={() => logout.mutate()}
              >
                <LogOut /> Salir
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <main className="mx-auto max-w-360 px-6 pt-10 pb-12 md:px-16">
        {children}
      </main>
    </>
  )
}
