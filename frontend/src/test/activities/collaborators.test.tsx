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
  AccountOut,
  ActivityDetail,
  ActivityTeacherOut,
} from '@/api/generated/model'
import { routeTree } from '@/routeTree.gen'

const me = {
  id: 100,
  username: 'prof1',
  first_name: 'Prof',
  last_name: 'Uno',
  role: 'teacher',
}

const account = (
  id: number,
  username: string,
  status: AccountOut['status'] = 'active',
): AccountOut => ({
  id,
  identifier: username,
  email: `${username}@ejemplo.es`,
  first_name: username,
  last_name: 'Docente',
  status,
})

type RequestLog = { method?: string; url?: string; data?: unknown }

let activity: ActivityDetail
let teachers: ActivityTeacherOut[]
let directory: AccountOut[]
let beforeWrite: (() => void) | null = null
let postGate: Promise<void> | null
const requests: RequestLog[] = []

const apiError = (status: number, code: string) =>
  new AxiosError(
    'error',
    undefined,
    {} as InternalAxiosRequestConfig,
    undefined,
    { status, data: { detail: { code } } } as AxiosResponse,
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
    if (config.url === '/activities') {
      return { items: [], total: 0, page: 1, page_size: 10 }
    }

    if (config.url === '/subjects/teacher-candidates') {
      const search = String(
        (config.params as { search?: string } | undefined)?.search ?? '',
      ).toLowerCase()
      return directory.filter(
        (t) =>
          t.status !== 'disabled' &&
          (t.identifier.includes(search) ||
            `${t.first_name} ${t.last_name}`.toLowerCase().includes(search)),
      )
    }

    if (config.url === '/activities/1/collaborators' && method === 'get') {
      return teachers
    }

    if (config.url === '/activities/1/collaborators' && method === 'post') {
      if (postGate) await postGate
      beforeWrite?.()
      const { credential } = config.data as { credential: string }
      const name = credential.trim().split(/\s+/).join(' ').toLowerCase()
      const byName = directory.filter(
        (t) => `${t.first_name} ${t.last_name}`.toLowerCase() === name,
      )
      const byIdentifier = directory.find((t) => t.identifier === credential)
      if (!byIdentifier && byName.length > 1)
        throw apiError(409, 'teacher_ambiguous')
      const target = byIdentifier ?? byName[0]
      if (!target) throw apiError(404, 'teacher_not_found')
      if (target.status === 'disabled') throw apiError(409, 'teacher_disabled')
      const current = teachers.find((t) => t.id === target.id)
      if (current?.role === 'owner')
        throw apiError(409, 'teacher_is_subject_teacher')
      if (current) throw apiError(409, 'already_collaborator')
      teachers = [...teachers, { ...target, role: 'collaborator' }]
      return teachers
    }

    const removal = config.url?.match(/^\/activities\/1\/collaborators\/(\d+)$/)
    if (removal && method === 'delete') {
      beforeWrite?.()
      const id = Number(removal[1])
      if (!teachers.some((t) => t.id === id && t.role === 'collaborator'))
        throw apiError(404, 'collaborator_not_found')
      teachers = teachers.filter((t) => t.id !== id)
      return undefined
    }

    return null
  },
}))

function renderPage(path = '/teacher/activities/1?step=collaborators') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    context: { queryClient },
    history: createMemoryHistory({
      initialEntries: [path],
    }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

const sent = (method: string, url: string) =>
  requests.find((r) => r.method === method && r.url === url)

const addField = () =>
  screen.findByRole('combobox', { name: 'Añadir profesor' })

async function addByTyping(
  user: ReturnType<typeof userEvent.setup>,
  credential: string,
) {
  await user.type(await addField(), credential)
  await user.click(screen.getByText('Añadir', { selector: 'button' }))
}

beforeEach(() => {
  beforeWrite = null
  requests.length = 0
  postGate = null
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
    my_role: 'owner',
    opens_at: null,
    closes_at: null,
    retired_at: null,
    submission_count: 0,
    created_at: now,
    updated_at: now,
  }
  teachers = [
    { ...account(100, 'profesor1'), role: 'owner' },
    { ...account(102, 'profesor2'), role: 'collaborator' },
    { ...account(104, 'profesor4'), role: 'collaborator' },
  ]
  directory = [
    ...teachers,
    account(103, 'profesor3'),
    account(105, 'profesor5', 'disabled'),
    account(106, 'profesor6', 'pending'),
    { ...account(107, 'agil1'), first_name: 'Ana', last_name: 'Gil' },
    { ...account(108, 'agil2'), first_name: 'Ana', last_name: 'Gil' },
  ]
})

describe('colaboradores docentes de una actividad', () => {
  it('lista responsables y colaboradores y solo permite retirar a los colaboradores', async () => {
    renderPage()

    const owner = (await screen.findByText('profesor1@ejemplo.es')).closest(
      'tr',
    )!
    expect(within(owner).getByText('Responsable')).toBeVisible()
    expect(within(owner).queryByRole('button')).not.toBeInTheDocument()

    const collaborator = screen.getByText('profesor2@ejemplo.es').closest('tr')!
    expect(within(collaborator).getByText('Colaborador')).toBeVisible()
    expect(
      screen.getByRole('button', {
        name: 'Retirar a profesor2 Docente como colaborador',
      }),
    ).toBeVisible()
    expect(screen.getAllByRole('button', { name: /^Retirar a/ })).toHaveLength(
      2,
    )
  })

  it('añade un profesor elegido de las sugerencias', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.type(await addField(), 'profesor3')
    await user.click(
      await screen.findByRole('option', { name: /profesor3 Docente/ }),
    )
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByText('Colaborador añadido.')).toBeVisible()
    expect(sent('post', '/activities/1/collaborators')?.data).toEqual({
      credential: 'profesor3',
    })
    expect(await screen.findByText('profesor3@ejemplo.es')).toBeVisible()
    expect(await addField()).toHaveValue('')
  })

  it('envía el nombre completo escrito para que lo resuelva el servidor', async () => {
    const user = userEvent.setup()
    renderPage()

    await addByTyping(user, 'profesor3 Docente')

    expect(await screen.findByText('profesor3@ejemplo.es')).toBeVisible()
    expect(sent('post', '/activities/1/collaborators')?.data).toEqual({
      credential: 'profesor3 Docente',
    })
  })

  it('añade al pulsar Enter sin ninguna sugerencia resaltada', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.type(await addField(), 'profesor6{Enter}')

    expect(await screen.findByText('profesor6@ejemplo.es')).toBeVisible()
    expect(sent('post', '/activities/1/collaborators')?.data).toEqual({
      credential: 'profesor6',
    })
  })

  it('con una sugerencia resaltada, Enter la elige y un segundo Enter la añade', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.type(await addField(), 'profesor3')
    await screen.findByRole('option', { name: /profesor3 Docente/ })
    await user.keyboard('{ArrowDown}{Enter}')

    expect(await addField()).toHaveValue('profesor3 Docente')
    expect(sent('post', '/activities/1/collaborators')).toBeUndefined()

    await user.keyboard('{Enter}')

    expect(await screen.findByText('profesor3@ejemplo.es')).toBeVisible()
    expect(sent('post', '/activities/1/collaborators')?.data).toEqual({
      credential: 'profesor3',
    })
  })

  it('muestra el estado de las cuentas que no están activas', async () => {
    teachers[2] = { ...teachers[2], status: 'disabled' }
    const user = userEvent.setup()
    renderPage()

    await addByTyping(user, 'profesor6')

    const pending = (await screen.findByText('profesor6@ejemplo.es')).closest(
      'tr',
    )!
    expect(within(pending).getByText('Pendiente de activación')).toBeVisible()
    const disabled = screen.getByText('profesor4@ejemplo.es').closest('tr')!
    expect(within(disabled).getByText('Desactivada')).toBeVisible()
    const active = screen.getByText('profesor2@ejemplo.es').closest('tr')!
    expect(within(active).queryByText('Activa')).not.toBeInTheDocument()
  })

  it('añade un profesor pendiente de activación escribiendo su identificador', async () => {
    const user = userEvent.setup()
    renderPage()

    await addByTyping(user, 'profesor6')

    expect(await screen.findByText('profesor6@ejemplo.es')).toBeVisible()
  })

  it.each([
    ['inexistente', /No existe ningún profesor con .* «inexistente»\./],
    ['profesor5', 'profesor5 tiene la cuenta desactivada.'],
    ['profesor5 Docente', 'profesor5 Docente tiene la cuenta desactivada.'],
    ['Ana Gil', /Hay varios profesores llamados «Ana Gil»/],
    ['profesor2', 'profesor2 ya es colaborador de esta actividad.'],
    [
      'profesor1',
      'profesor1 es profesor de la asignatura y ya gestiona la actividad.',
    ],
  ])('indica el motivo al rechazar «%s»', async (credential, message) => {
    const user = userEvent.setup()
    renderPage()

    await addByTyping(user, credential)

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(await addField()).toBeInvalid()
    expect(teachers).toHaveLength(3)
  })

  it('mantiene en el error el texto enviado aunque se siga escribiendo', async () => {
    let release = () => {}
    postGate = new Promise((resolve) => {
      release = resolve
    })
    const user = userEvent.setup()
    renderPage()
    await addByTyping(user, 'profesor5')
    await waitFor(() =>
      expect(sent('post', '/activities/1/collaborators')).toBeDefined(),
    )

    await user.type(await addField(), 'x')
    release()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'profesor5 tiene la cuenta desactivada.',
    )
  })

  it('limpia el error al volver a escribir', async () => {
    const user = userEvent.setup()
    renderPage()
    await addByTyping(user, 'profesor5')
    await screen.findByRole('alert')

    await user.type(await addField(), '0')

    await waitFor(() =>
      expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
    )
  })

  it('retira a un colaborador', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('button', {
        name: 'Retirar a profesor4 Docente como colaborador',
      }),
    )

    expect(await screen.findByText('Colaborador retirado.')).toBeVisible()
    expect(sent('delete', '/activities/1/collaborators/104')).toBeDefined()
    await waitFor(() =>
      expect(
        screen.queryByText('profesor4@ejemplo.es'),
      ).not.toBeInTheDocument(),
    )
  })

  it('explica el motivo y actualiza la lista si el colaborador ya no estaba', async () => {
    const user = userEvent.setup()
    renderPage()
    const button = await screen.findByRole('button', {
      name: 'Retirar a profesor4 Docente como colaborador',
    })
    teachers = teachers.filter((t) => t.id !== 104)

    await user.click(button)

    expect(
      await screen.findByText(
        'profesor4 Docente ya no es colaborador de esta actividad.',
      ),
    ).toBeVisible()
    await waitFor(() =>
      expect(
        screen.queryByText('profesor4@ejemplo.es'),
      ).not.toBeInTheDocument(),
    )
  })

  it('muestra en la tabla al profesor que otro responsable añadió antes', async () => {
    beforeWrite = () => {
      teachers = [...teachers, { ...directory[3], role: 'collaborator' }]
    }
    const user = userEvent.setup()
    renderPage()

    await addByTyping(user, 'profesor3')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'profesor3 ya es colaborador de esta actividad.',
    )
    expect(await screen.findByText('profesor3@ejemplo.es')).toBeVisible()
  })

  it('pasa a solo consulta si la actividad se retiró mientras se añadía', async () => {
    beforeWrite = () => {
      activity = {
        ...activity,
        status: 'retired',
        retired_at: new Date().toISOString(),
      }
      throw apiError(409, 'activity_retired')
    }
    const user = userEvent.setup()
    renderPage()

    await addByTyping(user, 'profesor3')

    expect(
      await screen.findByText(/la lista es de solo consulta/),
    ).toBeVisible()
    expect(
      screen.queryByRole('combobox', { name: 'Añadir profesor' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Retirar/ })).toBeNull()
  })

  it('oculta las acciones si el usuario dejó de ser responsable al retirar', async () => {
    beforeWrite = () => {
      activity = { ...activity, my_role: 'collaborator' }
      throw apiError(403, 'activity_owner_required')
    }
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('button', {
        name: 'Retirar a profesor4 Docente como colaborador',
      }),
    )

    expect(
      await screen.findByText(
        'Solo un profesor de la asignatura puede gestionar los colaboradores.',
      ),
    ).toBeVisible()
    expect(
      await screen.findByText(/ves esta lista sin poder modificarla/),
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: /Retirar/ })).toBeNull()
  })

  it('enfoca el campo desde su etiqueta, limita su longitud y le vincula el error', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByText('Añadir profesor'))
    const field = await addField()
    expect(field).toHaveFocus()
    expect(field).toHaveAttribute('maxlength', '255')

    await addByTyping(user, 'profesor5')

    await screen.findByRole('alert')
    expect(field).toHaveAccessibleDescription(
      'profesor5 tiene la cuenta desactivada.',
    )
  })

  it('explica en la creación por qué los colaboradores no están disponibles', async () => {
    renderPage('/teacher/activities/new')

    const button = await screen.findByRole('button', { name: 'Colaboradores' })
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription(
      'Disponible al editar la actividad, una vez creada.',
    )
  })

  it('muestra la lista sin poder modificarla a un colaborador', async () => {
    activity.my_role = 'collaborator'
    renderPage()

    expect(await screen.findByText('profesor2@ejemplo.es')).toBeVisible()
    expect(
      screen.queryByRole('combobox', { name: 'Añadir profesor' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Retirar/ })).toBeNull()
    expect(
      screen.getByText(/ves esta lista sin poder modificarla/),
    ).toBeVisible()
  })

  it('es de solo consulta en una actividad retirada', async () => {
    activity.status = 'retired'
    activity.retired_at = new Date().toISOString()
    renderPage()

    expect(await screen.findByText('profesor2@ejemplo.es')).toBeVisible()
    expect(
      screen.queryByRole('combobox', { name: 'Añadir profesor' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Retirar/ })).toBeNull()
    expect(screen.getByText(/la lista es de solo consulta/)).toBeVisible()
  })
})
