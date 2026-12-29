import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  AxiosError,
  type AxiosRequestConfig,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ActivityDetail,
  ArchiveError,
  TestCaseIn,
  TestCaseOut,
} from '@/api/generated/model'
import { MAX_CASES_ARCHIVE_BYTES } from '@/constants/test-cases'
import { routeTree } from '@/routeTree.gen'
import { testCaseSchema } from '@/types/test-cases'
import { archiveErrorMessage, casePreview } from '@/utils/test-cases'

const me = {
  id: 100,
  username: 'prof1',
  first_name: 'Prof',
  last_name: 'Uno',
  role: 'teacher',
}

type RequestLog = { method?: string; url?: string; data?: unknown }

let activity: ActivityDetail
let cases: TestCaseOut[]
let archive: { cases: TestCaseIn[] } | { errors: ArchiveError[] }
let beforeWrite: (() => void) | null
const requests: RequestLog[] = []

const apiError = (status: number, detail: object) =>
  new AxiosError(
    'error',
    undefined,
    {} as InternalAxiosRequestConfig,
    undefined,
    { status, data: { detail } } as AxiosResponse,
  )

vi.mock('@/api/client', () => ({
  axiosInstance: { interceptors: { response: { use: vi.fn() } } },
  apiClient: async (config: AxiosRequestConfig) => {
    const method = config.method?.toLowerCase()
    requests.push({ method, url: config.url, data: config.data })

    if (config.url === '/auth/me') return me
    if (config.url === '/subjects') return []
    if (config.url === '/groups') return []
    if (config.url === '/activities/1' && method === 'get') return activity

    const base = '/activities/1/test-cases'
    if (!config.url?.startsWith(base)) return null
    if (method === 'get') return cases
    beforeWrite?.()

    if (config.url === `${base}/import-preview`) {
      if ('errors' in archive)
        throw apiError(400, { code: 'invalid_archive', errors: archive.errors })
      return archive.cases
    }
    if (method === 'post') {
      const created = (config.data as { cases: TestCaseIn[] }).cases.map(
        (c, index) => ({ input: '', is_public: false, ...c, id: 50 + index }),
      )
      cases = [...cases, ...created]
      return created
    }
    const id = Number(config.url.slice(base.length + 1))
    if (method === 'delete') {
      cases = cases.filter((c) => c.id !== id)
      return undefined
    }
    cases = cases.map((c) =>
      c.id === id ? { ...c, ...(config.data as object) } : c,
    )
    return cases.find((c) => c.id === id)
  },
}))

function renderPage(path = '/teacher/activities/1?step=tests') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

const sent = (method: string, url: string) =>
  requests.find((r) => r.method === method && r.url === url)

const zip = () => new File(['zip'], 'casos.zip', { type: 'application/zip' })

const importZip = async (user: ReturnType<typeof userEvent.setup>) =>
  user.upload(await screen.findByLabelText('Archivo ZIP de casos'), zip())

const editButtons = () =>
  screen.queryAllByRole('button', { name: /^(Editar|Eliminar) caso/ })

beforeEach(() => {
  requests.length = 0
  beforeWrite = null
  const now = new Date().toISOString()
  activity = {
    id: 1,
    title: 'actividad1',
    statement: 'Enunciado',
    subject: { id: 1, name: 'Algoritmia' },
    groups: [],
    mode: 'study',
    modality: 'individual',
    language: 'python',
    time_limit_seconds: 1,
    memory_limit_mb: 256,
    status: 'open',
    my_role: 'collaborator',
    opens_at: null,
    closes_at: null,
    retired_at: null,
    submission_count: 0,
    created_at: now,
    updated_at: now,
  }
  cases = [
    { id: 1, input: '5 3\n1 2\n', expected_output: '2', is_public: true },
    { id: 2, input: '2 0', expected_output: '48', is_public: false },
  ]
  archive = {
    cases: [
      { input: '7 9', expected_output: '3', is_public: false },
      { input: '1 0', expected_output: '1', is_public: false },
    ],
  }
})

describe('casos de prueba de una actividad (IU-014)', () => {
  it('lista los casos con su resumen y su visibilidad', async () => {
    renderPage()

    expect(await screen.findByText('2 casos, 1 público')).toBeVisible()
    expect(screen.getByText('5 3 · 1 2')).toBeVisible()
    expect(screen.getByRole('switch', { name: 'Caso 1 público' })).toBeChecked()
    expect(
      screen.getByRole('switch', { name: 'Caso 2 público' }),
    ).not.toBeChecked()
    expect(screen.getByText('actividad1 no tiene entregas')).toBeVisible()
  })

  it('añade un caso y exige la salida esperada', async () => {
    cases = []
    const user = userEvent.setup()
    renderPage()

    expect(
      await screen.findByText('La actividad no tiene casos de prueba.'),
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Añadir caso' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Entrada'), '1 2')
    await user.click(
      within(dialog).getByRole('button', { name: 'Añadir caso' }),
    )
    expect(
      await within(dialog).findByText('Introduce la salida esperada.'),
    ).toBeVisible()
    expect(sent('post', '/activities/1/test-cases')).toBeUndefined()

    await user.type(within(dialog).getByLabelText('Salida esperada'), '3')
    await user.click(
      within(dialog).getByRole('switch', {
        name: 'Mostrar este caso a los estudiantes',
      }),
    )
    await user.click(
      within(dialog).getByRole('button', { name: 'Añadir caso' }),
    )

    expect(await screen.findByText('1 caso, 1 público')).toBeVisible()
    expect(sent('post', '/activities/1/test-cases')?.data).toEqual({
      cases: [{ input: '1 2', expected_output: '3', is_public: true }],
    })
  })

  it('edita un caso', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('button', { name: 'Editar caso 2' }),
    )
    const dialog = await screen.findByRole('dialog', { name: 'Editar caso 2' })
    const output = within(dialog).getByLabelText('Salida esperada')
    expect(output).toHaveValue('48')
    await user.clear(output)
    await user.type(output, '99')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('99')).toBeVisible()
    expect(sent('patch', '/activities/1/test-cases/2')?.data).toEqual({
      input: '2 0',
      expected_output: '99',
      is_public: false,
    })
  })

  it('cambia la visibilidad desde la tabla', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('switch', { name: 'Caso 2 público' }),
    )

    expect(await screen.findByText('2 casos, 2 públicos')).toBeVisible()
    await waitFor(() =>
      expect(sent('patch', '/activities/1/test-cases/2')?.data).toEqual({
        is_public: true,
      }),
    )
  })

  it('elimina un caso tras confirmarlo', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('button', { name: 'Eliminar caso 1' }),
    )
    expect(await screen.findByText('¿Eliminar el caso 1?')).toBeVisible()
    expect(sent('delete', '/activities/1/test-cases/1')).toBeUndefined()
    await user.click(screen.getByRole('button', { name: 'Eliminar caso' }))

    expect(await screen.findByText('1 caso, 0 públicos')).toBeVisible()
    expect(sent('delete', '/activities/1/test-cases/1')).toBeDefined()
  })

  it('importa un ZIP indicando antes la visibilidad', async () => {
    const user = userEvent.setup()
    renderPage()
    await importZip(user)

    expect(await screen.findByText('2 casos válidos')).toBeVisible()
    expect(screen.getByText('casos.zip')).toBeVisible()
    expect(cases).toHaveLength(2)
    await user.click(screen.getByRole('switch', { name: 'Caso 3 público' }))
    await user.click(screen.getByRole('button', { name: 'Añadir 2 casos' }))

    expect(await screen.findByText('4 casos, 2 públicos')).toBeVisible()
    expect(sent('post', '/activities/1/test-cases')?.data).toEqual({
      cases: [
        { input: '7 9', expected_output: '3', is_public: true },
        { input: '1 0', expected_output: '1', is_public: false },
      ],
    })
  })

  it('avisa antes de perder una importación sin confirmar', async () => {
    const user = userEvent.setup()
    renderPage()
    await importZip(user)
    await screen.findByText('2 casos válidos')

    await user.click(screen.getByRole('button', { name: /Participantes/ }))
    expect(await screen.findByText('Cambios sin guardar')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Seguir editando' }))

    await user.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(await screen.findByText('2 casos, 1 público')).toBeVisible()
    expect(sent('post', '/activities/1/test-cases')).toBeUndefined()
  })

  it('muestra los errores del archivo rechazado y permite elegir otro', async () => {
    archive = {
      errors: [
        { file: '7.in', code: 'missing_output' },
        { file: '8.out', code: 'missing_input' },
      ],
    }
    const user = userEvent.setup()
    renderPage()
    await importZip(user)

    expect(
      await screen.findByText('casos.zip rechazado: 2 errores'),
    ).toBeVisible()
    expect(screen.getByText('Falta la salida esperada 7.out')).toBeVisible()
    expect(screen.getByText('No tiene una entrada asociada')).toBeVisible()

    archive = { cases: [{ input: '1', expected_output: '1' }] }
    await importZip(user)
    expect(await screen.findByText('1 caso válido')).toBeVisible()
  })

  it.each([
    [{ submission_count: 3 }, /porque la actividad ya tiene entregas/],
    [{ mode: 'exam' as const }, /porque el examen ya se ha abierto/],
    [{ status: 'retired' as const }, null],
  ])('es de solo consulta con %o', async (changes, notice) => {
    activity = { ...activity, ...changes }
    renderPage()

    expect(await screen.findByText('Público')).toBeVisible()
    expect(screen.getByText('Privado')).toBeVisible()
    if (notice) expect(screen.getByText(notice)).toBeVisible()
    expect(screen.queryByRole('switch')).toBeNull()
    expect(editButtons()).toHaveLength(0)
    expect(screen.queryByRole('button', { name: /Importar casos/ })).toBeNull()
    expect(screen.queryByLabelText('Archivo ZIP de casos')).toBeNull()
  })

  it('pasa a solo consulta si llega una entrega mientras se edita', async () => {
    beforeWrite = () => {
      activity = { ...activity, submission_count: 1 }
      throw apiError(409, { code: 'activity_has_submissions' })
    }
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('switch', { name: 'Caso 2 público' }),
    )

    expect(
      await screen.findByText(
        'La actividad ya tiene entregas y sus casos no se pueden modificar.',
      ),
    ).toBeVisible()
    expect(await screen.findByText('2 casos, 1 público')).toBeVisible()
    await waitFor(() => expect(editButtons()).toHaveLength(0))
  })

  it('revierte el switch de visibilidad si falla la petición', async () => {
    beforeWrite = () => {
      throw apiError(500, { code: 'server_error' })
    }
    const user = userEvent.setup()
    renderPage()

    const toggle = await screen.findByRole('switch', { name: 'Caso 2 público' })
    expect(toggle).not.toBeChecked()
    await user.click(toggle)

    expect(
      await screen.findByText(
        'No se pudieron guardar los cambios. Inténtalo de nuevo.',
      ),
    ).toBeVisible()
    await waitFor(() =>
      expect(
        screen.getByRole('switch', { name: 'Caso 2 público' }),
      ).not.toBeChecked(),
    )
  })

  it('limpia la tabla de errores si el siguiente ZIP falla con 409', async () => {
    archive = {
      errors: [{ file: '7.in', code: 'missing_output' }],
    }
    const user = userEvent.setup()
    renderPage()
    await importZip(user)

    expect(
      await screen.findByText('casos.zip rechazado: 1 error'),
    ).toBeVisible()

    beforeWrite = () => {
      throw apiError(409, { code: 'too_many_cases' })
    }
    await importZip(user)

    expect(
      await screen.findByText('Una actividad admite 100 casos como máximo.'),
    ).toBeVisible()
    expect(screen.queryByText('casos.zip rechazado: 1 error')).toBeNull()
  })

  it('rechaza un ZIP mayor de 10 MiB sin subirlo al servidor', async () => {
    const user = userEvent.setup()
    renderPage()
    const oversized = new File(['x'], 'grande.zip', { type: 'application/zip' })
    Object.defineProperty(oversized, 'size', {
      value: MAX_CASES_ARCHIVE_BYTES + 1,
    })

    await user.upload(
      await screen.findByLabelText('Archivo ZIP de casos'),
      oversized,
    )

    expect(
      await screen.findByText('grande.zip rechazado: 1 error'),
    ).toBeVisible()
    expect(screen.getByText('Supera el tamaño máximo de 10 MiB')).toBeVisible()
    expect(
      sent('post', '/activities/1/test-cases/import-preview'),
    ).toBeUndefined()
  })

  it('recarga la lista al cambiar la visibilidad para no perder casos recientes', async () => {
    beforeWrite = () => {
      cases = [
        ...cases,
        { id: 3, input: '9', expected_output: '9', is_public: false },
      ]
    }
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('switch', { name: 'Caso 2 público' }),
    )

    expect(await screen.findByText('3 casos, 2 públicos')).toBeVisible()
  })

  it('resume los casos en la revisión y permite ir a editarlos', async () => {
    const user = userEvent.setup()
    renderPage('/teacher/activities/1?step=review')

    expect(await screen.findByText('2, 1 público')).toBeVisible()
    const section = screen
      .getByRole('heading', { name: 'Casos de prueba' })
      .closest('section')!
    await user.click(within(section).getByRole('button', { name: 'Editar' }))
    expect(await screen.findByText('2 casos, 1 público')).toBeVisible()
  })
})

describe('textos de los casos de prueba', () => {
  it.each([
    ['', ''],
    ['2 0\n', '2 0'],
    ['a\r\nb', 'a · b'],
    ['a\nb\nc', 'a · b …'],
    ['x'.repeat(50), `${'x'.repeat(40)} …`],
  ])('resume %j', (text, expected) => {
    expect(casePreview(text)).toBe(expected)
  })

  it('nombra la salida que falta conservando la carpeta', () => {
    expect(
      archiveErrorMessage({ file: 'casos/7.IN', code: 'missing_output' }),
    ).toBe('Falta la salida esperada casos/7.out')
  })

  it('valida el tamaño en bytes UTF-8 y rechaza caracteres nulos', () => {
    expect(
      testCaseSchema.safeParse({
        input: 'ñ'.repeat(600 * 1024),
        expected_output: '1',
        is_public: false,
      }).success,
    ).toBe(false)

    expect(
      testCaseSchema.safeParse({
        input: 'a\0b',
        expected_output: '1',
        is_public: false,
      }).success,
    ).toBe(false)
  })
})
