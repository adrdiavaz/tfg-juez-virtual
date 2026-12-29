import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  AxiosError,
  type AxiosRequestConfig,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios'
import type { ComponentProps } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReferenceSolutionOut } from '@/api/generated/model'
import { ReferenceSolution } from '@/components/activities/reference-solution'
import { Toaster } from '@/components/ui/sonner'
import { MAX_SOURCE_BYTES } from '@/constants/verdicts'

const URL = '/activities/1/reference-solution'

/** Successive answers of the API; the last one repeats. */
let answers: (ReferenceSolutionOut | null)[]
let rejection: { status: number; code: string } | null
const uploads: FormData[] = []

vi.mock('@/api/client', () => ({
  axiosInstance: { interceptors: { response: { use: vi.fn() } } },
  apiClient: async (config: AxiosRequestConfig) => {
    if (config.url !== URL) return null
    if (config.method?.toLowerCase() === 'put') {
      uploads.push(config.data as FormData)
      if (rejection)
        throw new AxiosError(
          'error',
          undefined,
          {} as InternalAxiosRequestConfig,
          undefined,
          {
            status: rejection.status,
            data: { detail: { code: rejection.code } },
          } as AxiosResponse,
        )
    }
    return answers.length > 1 ? answers.shift() : answers[0]
  },
}))

const solution = (
  changes: Partial<ReferenceSolutionOut> = {},
): ReferenceSolutionOut => ({
  filename: 'referencia.py',
  outdated: false,
  status: 'finished',
  verdict: 'accepted',
  compile_output: null,
  executions: [
    { position: 1, verdict: 'accepted', time_ms: 10, memory_kb: 3000 },
  ],
  ...changes,
})

const pending = (status: 'queued' | 'running' | 'failed') =>
  solution({ status, verdict: null, executions: [] })

function renderCard(props: Partial<ComponentProps<typeof ReferenceSolution>>) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <ReferenceSolution
        activityId={1}
        language="python"
        hasCases
        canValidate
        {...props}
      />
      <Toaster />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  answers = [null]
  rejection = null
  uploads.length = 0
})

describe('validación con solución de referencia (IU-014)', () => {
  it('envía la solución y consulta hasta tener el veredicto', async () => {
    answers = [
      null,
      pending('queued'),
      pending('running'),
      solution({
        verdict: 'time_limit_exceeded',
        executions: [
          { position: 1, verdict: 'accepted', time_ms: 10, memory_kb: 3000 },
          {
            position: 2,
            verdict: 'time_limit_exceeded',
            time_ms: 1000,
            memory_kb: 3000,
          },
        ],
      }),
    ]
    renderCard({})

    await screen.findByRole('button', { name: 'Validar solución' })
    const file = new File(['print(1)'], 'referencia.py')
    await userEvent.upload(
      screen.getByLabelText('Archivo de la solución de referencia'),
      file,
    )

    expect(await screen.findByText('Recibida')).toBeVisible()
    expect(uploads[0].get('file')).toEqual(file)
    expect(
      await screen.findByText('En evaluación', {}, { timeout: 2000 }),
    ).toBeVisible()
    expect(
      await screen.findByText('Veredicto global', {}, { timeout: 2000 }),
    ).toBeVisible()
    expect(screen.getAllByText('Tiempo excedido')).toHaveLength(2)
    expect(screen.getByText('Caso 2')).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'Validar otra solución' }),
    ).toBeEnabled()
  })

  it('no permite validar sin casos', async () => {
    renderCard({ hasCases: false })

    expect(
      await screen.findByRole('button', { name: 'Validar solución' }),
    ).toBeDisabled()
    expect(screen.getByText(/Añade algún caso de prueba/)).toBeVisible()
  })

  it('distingue el fallo técnico de un veredicto', async () => {
    answers = [pending('failed')]
    renderCard({})

    expect(await screen.findByText('Fallo técnico')).toBeVisible()
    expect(screen.getByText(/por un problema del servicio/)).toBeVisible()
    expect(screen.queryByText('Veredicto global')).toBeNull()
  })

  it('muestra el mensaje del compilador', async () => {
    answers = [
      solution({
        verdict: 'compile_error',
        compile_output: 'SyntaxError: invalid syntax',
        executions: [],
      }),
    ]
    renderCard({})

    expect(await screen.findByText('Error de compilación')).toBeVisible()
    expect(screen.getByText('SyntaxError: invalid syntax')).toBeVisible()
  })

  it('avisa de un resultado desactualizado', async () => {
    answers = [solution({ outdated: true })]
    renderCard({})

    expect(
      await screen.findByText(/han cambiado después de esta validación/),
    ).toBeVisible()
  })

  it('en solo consulta muestra el resultado sin permitir otra validación', async () => {
    answers = [solution()]
    renderCard({ canValidate: false })

    expect(await screen.findByText('Veredicto global')).toBeVisible()
    expect(screen.queryByRole('button')).toBeNull()
    expect(
      screen.queryByLabelText('Archivo de la solución de referencia'),
    ).toBeNull()
  })

  it('explica por qué se rechaza un archivo', async () => {
    rejection = { status: 400, code: 'wrong_extension' }
    renderCard({ language: 'cpp' })

    await screen.findByRole('button', { name: 'Validar solución' })
    await userEvent.upload(
      screen.getByLabelText('Archivo de la solución de referencia'),
      new File(['x'], 'referencia.cpp'),
    )

    expect(
      await screen.findByText(
        'La solución debe ser un archivo de C++ (.cpp, .cc, .cxx).',
      ),
    ).toBeVisible()
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Validar solución' }),
      ).toBeEnabled(),
    )
  })

  it('indica la clase principal solo en Java', async () => {
    renderCard({ language: 'java' })
    expect(await screen.findByText(/debe llamarse Main/)).toBeVisible()
  })

  it('rechaza una solución mayor de 256 KiB sin subirla al servidor', async () => {
    renderCard({})
    await screen.findByRole('button', { name: 'Validar solución' })
    const oversized = new File(['x'], 'grande.py')
    Object.defineProperty(oversized, 'size', { value: MAX_SOURCE_BYTES + 1 })

    await userEvent.upload(
      screen.getByLabelText('Archivo de la solución de referencia'),
      oversized,
    )

    expect(
      await screen.findByText('La solución no puede superar 256 KiB.'),
    ).toBeVisible()
    expect(uploads).toHaveLength(0)
  })
})
