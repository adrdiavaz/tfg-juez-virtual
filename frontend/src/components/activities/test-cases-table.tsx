import type { ReactNode } from 'react'
import type { TestCaseIn } from '@/api/generated/model'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { casePreview } from '@/utils/test-cases'

type Props<T extends TestCaseIn & { id?: number }> = {
  cases: T[]
  firstNumber?: number
  onVisibilityChange?: (testCase: T, isPublic: boolean) => void
  actions?: (testCase: T, number: number) => ReactNode
}

export function TestCasesTable<T extends TestCaseIn & { id?: number }>({
  cases,
  firstNumber = 1,
  onVisibilityChange,
  actions,
}: Props<T>) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Caso</TableHead>
          <TableHead className="w-full">Entrada</TableHead>
          <TableHead>Salida esperada</TableHead>
          <TableHead>
            {onVisibilityChange ? 'Público' : 'Visibilidad'}
          </TableHead>
          {actions && (
            <TableHead>
              <span className="sr-only">Acciones</span>
            </TableHead>
          )}
        </TableRow>
      </TableHeader>
      <TableBody>
        {cases.map((testCase, index) => {
          const number = firstNumber + index
          return (
            <TableRow key={testCase.id ?? number}>
              <TableCell className="font-medium">{number}</TableCell>
              <TableCell className="font-mono">
                {casePreview(testCase.input ?? '') || (
                  <span className="font-sans text-muted-foreground">
                    Sin entrada
                  </span>
                )}
              </TableCell>
              <TableCell className="font-mono">
                {casePreview(testCase.expected_output)}
              </TableCell>
              <TableCell>
                {onVisibilityChange ? (
                  <Switch
                    checked={testCase.is_public ?? false}
                    aria-label={`Caso ${number} público`}
                    onCheckedChange={(checked) =>
                      onVisibilityChange(testCase, checked)
                    }
                  />
                ) : testCase.is_public ? (
                  'Público'
                ) : (
                  <span className="text-muted-foreground">Privado</span>
                )}
              </TableCell>
              {actions && <TableCell>{actions(testCase, number)}</TableCell>}
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
