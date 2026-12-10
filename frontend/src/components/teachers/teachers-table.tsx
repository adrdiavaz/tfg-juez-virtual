import { Power, RefreshCw, Send } from 'lucide-react'
import type { TeacherOut } from '@/api/generated/model'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { RowActions } from '@/components/shared/row-actions'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { fullName, initials } from '@/utils/accounts'
import { statusUi } from '@/constants/accounts'

type Props = {
  teachers: TeacherOut[]
  busy: boolean
  onEdit: (teacher: TeacherOut) => void
  onDeactivate: (teacher: TeacherOut) => void
  onReactivate: (teacher: TeacherOut) => void
  onResend: (teacher: TeacherOut) => void
}

export function TeachersTable({
  teachers,
  busy,
  onEdit,
  onDeactivate,
  onReactivate,
  onResend,
}: Props) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Profesor</TableHead>
          <TableHead>Identificador</TableHead>
          <TableHead>Estado</TableHead>
          <TableHead>
            <span className="sr-only">Acciones</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {teachers.map((teacher) => {
          const name = fullName(teacher)
          const status = statusUi[teacher.status]
          return (
            <TableRow key={teacher.id}>
              <TableCell>
                <div className="flex items-center gap-3">
                  <Avatar>
                    <AvatarFallback className="bg-avatar text-xs font-semibold text-primary">
                      {initials(teacher)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="leading-tight">
                    <div className="font-medium">{name}</div>
                    <div className="text-xs text-muted-foreground">
                      {teacher.email}
                    </div>
                  </div>
                </div>
              </TableCell>
              <TableCell className="text-muted-foreground">
                {teacher.identifier}
              </TableCell>
              <TableCell>
                <Badge variant={status.variant}>
                  <status.icon aria-hidden /> {status.label}
                </Badge>
              </TableCell>
              <TableCell className="pr-0">
                <RowActions
                  name={name}
                  busy={busy}
                  onEdit={() => onEdit(teacher)}
                  actions={
                    teacher.status === 'active'
                      ? [
                          {
                            label: 'Desactivar',
                            icon: Power,
                            destructive: true,
                            onSelect: () => onDeactivate(teacher),
                          },
                        ]
                      : teacher.status === 'pending'
                        ? [
                            {
                              label: 'Reenviar invitación',
                              icon: Send,
                              onSelect: () => onResend(teacher),
                            },
                          ]
                        : [
                            {
                              label: 'Reactivar',
                              icon: RefreshCw,
                              onSelect: () => onReactivate(teacher),
                            },
                          ]
                  }
                />
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
