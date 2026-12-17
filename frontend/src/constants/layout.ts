import type { Role } from '@/api/generated/model'
import type { NavItem } from '@/types/layout'

export const navByRole: Record<Role, NavItem[]> = {
  student: [{ to: '/student', label: 'Inicio' }],
  teacher: [
    { to: '/teacher', label: 'Panel' },
    { to: '/teacher/students', label: 'Alumnos' },
    { to: '/teacher/subjects', label: 'Asignaturas' },
    { to: '/teacher/activities', label: 'Actividades' },
  ],
  admin: [{ to: '/admin/teachers', label: 'Profesores' }],
}
