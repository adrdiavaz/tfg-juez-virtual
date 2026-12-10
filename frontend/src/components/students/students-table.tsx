import { Send, Users } from 'lucide-react'
import type { StudentOut } from '@/api/generated/model'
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
import { groupLabel } from '@/utils/labels'

type Props = {
  students: StudentOut[]
  busy: boolean
  onEdit: (student: StudentOut) => void
  onResend: (student: StudentOut) => void
}

export function StudentsTable({ students, busy, onEdit, onResend }: Props) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Alumno</TableHead>
          <TableHead>Identificador</TableHead>
          <TableHead>Grupos</TableHead>
          <TableHead>Estado</TableHead>
          <TableHead>
            <span className="sr-only">Acciones</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {students.map((student) => {
          const name = fullName(student)
          const status = statusUi[student.status]
          return (
            <TableRow key={student.id}>
              <TableCell>
                <div className="flex items-center gap-3">
                  <Avatar>
                    <AvatarFallback className="bg-avatar text-xs font-semibold text-primary">
                      {initials(student)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="leading-tight">
                    <div className="font-medium">{name}</div>
                    <div className="text-xs text-muted-foreground">
                      {student.email}
                    </div>
                  </div>
                </div>
              </TableCell>
              <TableCell className="text-muted-foreground">
                {student.identifier}
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-1.5">
                  {(student.groups ?? []).map((group) => (
                    <Badge key={group.id}>
                      <Users aria-hidden /> {groupLabel(group)}
                    </Badge>
                  ))}
                </div>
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
                  onEdit={() => onEdit(student)}
                  actions={
                    student.status === 'pending'
                      ? [
                          {
                            label: 'Reenviar invitación',
                            icon: Send,
                            onSelect: () => onResend(student),
                          },
                        ]
                      : []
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
