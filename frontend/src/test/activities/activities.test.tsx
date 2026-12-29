import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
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
  GroupOut,
  SubjectOut,
} from '@/api/generated/model'
import { routeTree } from '@/routeTree.gen'

const teacher = {
  id: 100,
  username: 'prof1',
  first_name: 'Prof',
  last_name: 'Uno',
  role: 'teacher',
}

type RequestLog = {
  method?: string
  url?: string
  params?: Record<string, unknown>
  data?: unknown
}

let activities: ActivityDetail[]
let subjects: SubjectOut[]
let groups: GroupOut[]
const requests: RequestLog[] = []

const apiError = (status: number, detail: unknown) =>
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
    requests.push({
      method,
      url: config.url,
      params: config.params as Record<string, unknown> | undefined,
      data: config.data,
    })

    if (config.url === '/auth/me') return teacher
    if (config.url === '/subjects' && method === 'get') return subjects
    if (config.url === '/groups' && method === 'get') {
      const subjectId = config.params?.subject_id as number | undefined
      const managed = groups.filter((g) =>
        subjects.some((s) => s.id === g.subject_id),
      )
      return subjectId
        ? managed.filter((g) => g.subject_id === subjectId)
        : managed
    }

    if (config.url === '/activities' && method === 'get') {
      const params = (config.params ?? {}) as {
        search?: string
        mode?: string
        status?: string
        subject_id?: number
        group_id?: number
      }
      const search = (params.search ?? '').toLowerCase()
      const items = activities.filter((a) => {
        if (search && !a.title.toLowerCase().includes(search)) return false
        if (params.mode && a.mode !== params.mode) return false
        if (params.status && a.status !== params.status) return false
        if (params.subject_id && a.subject.id !== params.subject_id)
          return false
        if (params.group_id && !a.groups.some((g) => g.id === params.group_id))
          return false
        return true
      })
      return { items, total: items.length, page: 1, page_size: 10 }
    }

    if (config.url === '/activities' && method === 'post') {
      const body = config.data as {
        title: string
        statement: string
        subject_id: number
        group_ids?: number[]
        mode?: 'study' | 'exam'
        modality?: 'individual' | 'team'
        language?: 'python' | 'java' | 'c' | 'cpp'
        time_limit_seconds?: number
        memory_limit_mb?: number
        opens_at?: string | null
        closes_at?: string | null
      }
      const subject =
        subjects.find((s) => s.id === body.subject_id) ?? subjects[0]
      const assignedGroups = groups
        .filter((g) => (body.group_ids ?? []).includes(g.id))
        .map(({ id, name, subject_id, subject_name }) => ({
          id,
          name,
          subject_id,
          subject_name,
        }))
      const created: ActivityDetail = {
        id: 99,
        title: body.title,
        statement: body.statement,
        subject: { id: subject.id, name: subject.name },
        groups: assignedGroups,
        mode: body.mode ?? 'study',
        modality: body.modality ?? 'individual',
        language: body.language ?? 'python',
        time_limit_seconds: body.time_limit_seconds ?? 1,
        memory_limit_mb: body.memory_limit_mb ?? 256,
        status: body.mode === 'exam' ? 'upcoming' : 'open',
        my_role: 'owner',
        opens_at: body.opens_at ?? null,
        closes_at: body.closes_at ?? null,
        retired_at: null,
        submission_count: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }
      activities.unshift(created)
      return created
    }

    const extendMatch = /^\/activities\/(\d+)\/extend-close$/.exec(
      config.url ?? '',
    )
    if (extendMatch && method === 'post') {
      const id = Number(extendMatch[1])
      const target = activities.find((a) => a.id === id)
      if (!target) throw apiError(404, { code: 'activity_not_found' })
      const newClose = (config.data as { closes_at: string }).closes_at
      if (
        target.closes_at &&
        Date.parse(newClose) <= Date.parse(target.closes_at)
      ) {
        throw apiError(409, { code: 'close_not_after_current' })
      }
      target.closes_at = newClose
      target.updated_at = new Date().toISOString()
      return { ...target }
    }

    const groupsMatch = /^\/activities\/(\d+)\/groups$/.exec(config.url ?? '')
    if (groupsMatch && method === 'get') {
      const target = activities.find((a) => a.id === Number(groupsMatch[1]))
      if (!target) throw apiError(404, { code: 'activity_not_found' })
      return groups.filter((g) => g.subject_id === target.subject.id)
    }

    const detailMatch = /^\/activities\/(\d+)$/.exec(config.url ?? '')
    if (detailMatch) {
      const id = Number(detailMatch[1])
      const idx = activities.findIndex((a) => a.id === id)
      if (idx === -1) throw apiError(404, { code: 'activity_not_found' })
      const target = activities[idx]

      if (method === 'get') return { ...target }

      if (method === 'patch') {
        const patch = config.data as Record<string, unknown>
        if (
          target.submission_count > 0 &&
          ('language' in patch || 'mode' in patch)
        ) {
          throw apiError(409, { code: 'activity_has_submissions' })
        }
        const nextSubject =
          typeof patch.subject_id === 'number'
            ? subjects.find((s) => s.id === patch.subject_id)
            : undefined
        const subjectChanged =
          nextSubject !== undefined && nextSubject.id !== target.subject.id
        const updated: ActivityDetail = {
          ...target,
          ...(patch as Partial<ActivityDetail>),
          ...(subjectChanged
            ? {
                subject: { id: nextSubject.id, name: nextSubject.name },
                groups: [],
              }
            : {}),
          updated_at: new Date(Date.now() + 1000).toISOString(),
        }
        activities[idx] = updated
        return updated
      }

      if (method === 'delete') {
        if (target.my_role !== 'owner') {
          throw apiError(403, { code: 'activity_owner_required' })
        }
        if (target.submission_count > 0) {
          target.status = 'retired'
          target.retired_at = new Date().toISOString()
          return { outcome: 'retired', activity: { ...target } }
        }
        activities.splice(idx, 1)
        return { outcome: 'deleted', activity: null }
      }
    }

    return null
  },
}))

function renderPage(path = '/teacher') {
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

beforeEach(() => {
  const now = Date.now()
  subjects = [
    {
      id: 1,
      name: 'Algoritmia',
      teachers: [],
      group_count: 2,
      student_count: 10,
    },
    {
      id: 2,
      name: 'Estructuras',
      teachers: [],
      group_count: 1,
      student_count: 5,
    },
  ]
  groups = [
    {
      id: 10,
      name: 'grupoA',
      subject_id: 1,
      subject_name: 'Algoritmia',
      member_count: 5,
    },
    {
      id: 11,
      name: 'grupoB',
      subject_id: 1,
      subject_name: 'Algoritmia',
      member_count: 5,
    },
    {
      id: 12,
      name: 'grupoC',
      subject_id: 2,
      subject_name: 'Estructuras',
      member_count: 5,
    },
  ]
  activities = [
    {
      id: 1,
      title: 'actividad1',
      statement: 'Enunciado 1',
      subject: { id: 1, name: 'Algoritmia' },
      groups: [
        { id: 10, name: 'grupoA', subject_id: 1, subject_name: 'Algoritmia' },
      ],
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
      submission_count: 312,
      created_at: new Date(now - 10_000).toISOString(),
      updated_at: new Date(now - 10_000).toISOString(),
    },
    {
      id: 2,
      title: 'examen1',
      statement: 'Enunciado examen',
      subject: { id: 2, name: 'Estructuras' },
      groups: [],
      mode: 'exam',
      modality: 'individual',
      language: 'java',
      time_limit_seconds: 2,
      memory_limit_mb: 512,
      status: 'open',
      my_role: 'collaborator',
      opens_at: new Date(now - 30 * 60_000).toISOString(),
      closes_at: new Date(now + 90 * 60_000).toISOString(),
      retired_at: null,
      submission_count: 0,
      created_at: new Date(now - 20_000).toISOString(),
      updated_at: new Date(now - 20_000).toISOString(),
    },
    {
      id: 3,
      title: 'actividad_sin_entregas',
      statement: 'Enunciado 3',
      subject: { id: 1, name: 'Algoritmia' },
      groups: [],
      mode: 'study',
      modality: 'team',
      language: 'c',
      time_limit_seconds: 1,
      memory_limit_mb: 256,
      status: 'open',
      my_role: 'owner',
      opens_at: null,
      closes_at: null,
      retired_at: null,
      submission_count: 0,
      created_at: new Date(now - 30_000).toISOString(),
      updated_at: new Date(now - 30_000).toISOString(),
    },
  ]
  requests.length = 0
})

describe('panel del profesor (IU-008)', () => {
  it('muestra las actividades con su papel, modo, estado y acceso a gestionar', async () => {
    renderPage('/teacher')

    expect(await screen.findByText('actividad1')).toBeVisible()
    expect(screen.getByText('examen1')).toBeVisible()
    expect(screen.getAllByText('Responsable').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Colaborador')).toBeVisible()
    expect(
      screen.getAllByText('Sin fecha de cierre').length,
    ).toBeGreaterThanOrEqual(1)

    const manageLinks = screen.getAllByRole('link', { name: 'Gestionar' })
    expect(manageLinks[0]).toHaveAttribute('href', '/teacher/activities/1')
  })

  it('muestra el estado vacío y permite ir a crear la primera actividad', async () => {
    activities = []
    renderPage('/teacher')

    expect(
      await screen.findByText('Todavía no tienes actividades'),
    ).toBeVisible()
    const cta = screen.getByRole('link', { name: 'Crear actividad' })
    expect(cta).toHaveAttribute('href', '/teacher/activities/new')
  })
})

describe('gestión de actividades (IU-011)', () => {
  it('filtra por título, modo y asignatura, y oculta eliminar al colaborador', async () => {
    const user = userEvent.setup()
    renderPage('/teacher/activities')

    expect(await screen.findByText('actividad1')).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'Eliminar actividad1' }),
    ).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Eliminar examen1' }),
    ).not.toBeInTheDocument()

    expect(screen.queryByLabelText('Filtrar por grupo')).not.toBeInTheDocument()
    await user.click(await screen.findByLabelText('Filtrar por asignatura'))
    await user.click(await screen.findByRole('option', { name: 'Algoritmia' }))
    expect(await screen.findByLabelText('Filtrar por grupo')).toBeVisible()
    await user.click(screen.getByLabelText('Filtrar por grupo'))
    await user.click(await screen.findByRole('option', { name: 'grupoA' }))

    await waitFor(() => {
      expect(screen.getByText('actividad1')).toBeVisible()
      expect(
        screen.queryByText('actividad_sin_entregas'),
      ).not.toBeInTheDocument()
    })
  })

  it('filtra por título y oculta eliminar al colaborador', async () => {
    const user = userEvent.setup()
    renderPage('/teacher/activities')

    expect(await screen.findByText('actividad1')).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'Eliminar actividad1' }),
    ).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Eliminar examen1' }),
    ).not.toBeInTheDocument()

    await user.type(screen.getByLabelText('Buscar actividad'), 'examen1')

    await waitFor(() => {
      expect(screen.queryByText('actividad1')).not.toBeInTheDocument()
      expect(screen.getByText('examen1')).toBeVisible()
    })
  })

  it('elimina una actividad sin entregas tras confirmar', async () => {
    const user = userEvent.setup()
    renderPage('/teacher/activities')

    await user.click(
      await screen.findByRole('button', {
        name: 'Eliminar actividad_sin_entregas',
      }),
    )
    expect(
      await screen.findByText('¿Eliminar actividad_sin_entregas?'),
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Eliminar actividad' }))

    expect(
      await screen.findByText('Actividad actividad_sin_entregas eliminada.'),
    ).toBeVisible()
    expect(sent('delete', '/activities/3')).toBeDefined()
  })

  it('retira una actividad con entregas mostrando el aviso en el modal', async () => {
    const user = userEvent.setup()
    renderPage('/teacher/activities')

    await user.click(
      await screen.findByRole('button', { name: 'Eliminar actividad1' }),
    )
    expect(
      await screen.findByText(
        /actividad1 tiene 312 entregas, así que se retirará/,
      ),
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Retirar actividad' }))

    expect(
      await screen.findByText(/Actividad actividad1 retirada/),
    ).toBeVisible()
    expect(sent('delete', '/activities/1')).toBeDefined()
  })
})

describe('asistente de creación (IU-012, IU-013, IU-016)', () => {
  it('valida fechas de examen, permite asignar grupos y crea la actividad tras revisión', async () => {
    const user = userEvent.setup()
    renderPage('/teacher/activities/new')

    // Paso 1: Información general
    expect(
      await screen.findByRole('button', { name: /Colaboradores/ }),
    ).toBeDisabled()
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Guardar y continuar' }),
      ).toBeEnabled(),
    )
    await user.type(screen.getByLabelText('Título'), 'actividad5')
    await user.type(screen.getByLabelText('Enunciado'), 'Calcula la suma.')
    await user.click(
      screen.getByRole('button', { name: 'Guardar y continuar' }),
    )

    // Paso 2: volver al paso 1 debe mostrar "Guardado"
    await screen.findByRole('radio', { name: /Examen/ })
    await user.click(screen.getByRole('button', { name: /Anterior/ }))
    expect(await screen.findByText('Guardado')).toBeVisible()
    await user.click(
      screen.getByRole('button', { name: 'Guardar y continuar' }),
    )

    // Paso 2: Modo y disponibilidad (examen con cierre <= apertura)
    await user.click(await screen.findByRole('radio', { name: /Examen/ }))
    await user.click(screen.getByRole('radio', { name: /Por equipos/ }))

    const today = new Date()
    const tomorrow = new Date(Date.now() + 24 * 3600_000)
    const dayPattern = (date: Date) =>
      new RegExp(
        `, ${date.getDate()} de ${date.toLocaleString('es-ES', { month: 'long' })}`,
      )

    // Apertura en el pasado (hoy a las 00:01) debe rechazarse
    await user.click(await screen.findByLabelText('Apertura'))
    const gridPast = await screen.findByRole('grid')
    await user.click(
      within(gridPast).getByRole('button', {
        name: dayPattern(today),
      }),
    )
    fireEvent.change(screen.getByLabelText('Hora'), {
      target: { value: '00:01' },
    })
    await user.click(screen.getByLabelText('Apertura'))

    await user.click(screen.getByLabelText('Cierre'))
    const gridClose = await screen.findByRole('grid')
    await user.click(
      within(gridClose).getByRole('button', {
        name: dayPattern(tomorrow),
      }),
    )
    fireEvent.change(screen.getByLabelText('Hora'), {
      target: { value: '10:00' },
    })
    await user.click(screen.getByLabelText('Cierre'))

    await user.click(
      screen.getByRole('button', { name: 'Guardar y continuar' }),
    )
    expect(
      await screen.findByText(
        'La apertura debe ser posterior a la hora actual.',
      ),
    ).toBeVisible()

    // Corregir apertura a mañana 12:00 (cierre 10:00 <= apertura 12:00)
    await user.click(screen.getByLabelText('Apertura'))
    const gridOpen = await screen.findByRole('grid')
    await user.click(
      within(gridOpen).getByRole('button', {
        name: dayPattern(tomorrow),
      }),
    )
    fireEvent.change(screen.getByLabelText('Hora'), {
      target: { value: '12:00' },
    })
    await user.click(screen.getByLabelText('Apertura'))

    await user.click(
      screen.getByRole('button', { name: 'Guardar y continuar' }),
    )
    expect(
      await screen.findByText('El cierre debe ser posterior a la apertura.'),
    ).toBeVisible()

    await user.click(screen.getByLabelText('Cierre'))
    await screen.findByRole('grid')
    fireEvent.change(screen.getByLabelText('Hora'), {
      target: { value: '14:00' },
    })
    await user.click(screen.getByLabelText('Cierre'))

    await user.click(
      screen.getByRole('button', { name: 'Guardar y continuar' }),
    )

    // Paso 3: Evaluación
    expect(
      await screen.findByLabelText('Límite de tiempo por caso'),
    ).toHaveValue(1)
    expect(screen.getByLabelText('Límite de memoria')).toHaveValue(256)
    await user.clear(screen.getByLabelText('Límite de tiempo por caso'))
    await user.type(screen.getByLabelText('Límite de tiempo por caso'), '4')
    await user.click(
      screen.getByRole('button', { name: 'Guardar y continuar' }),
    )

    // Paso 4: Casos de prueba (placeholder)
    expect(
      await screen.findByRole('heading', { name: 'Casos de prueba' }),
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: /Siguiente/ }))

    // Paso 5: Participantes (elegir grupoA)
    await user.type(await screen.findByLabelText('Grupos asignados'), 'grupoA')
    await user.click(await screen.findByRole('option', { name: /grupoA/ }))
    await user.click(
      screen.getByRole('button', { name: 'Guardar y continuar' }),
    )

    // Paso 6: Revisión
    expect(
      await screen.findByRole('heading', { name: 'Revisión' }),
    ).toBeVisible()
    expect(screen.getByText('actividad5')).toBeVisible()
    expect(screen.getByText('Algoritmia')).toBeVisible()
    expect(screen.getByText('4 s · 256 MB')).toBeVisible()
    expect(screen.getByText('grupoA')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Crear actividad' }))

    expect(
      await screen.findByText('Actividad actividad5 creada.'),
    ).toBeVisible()
    const createdReq = sent('post', '/activities')?.data as Record<
      string,
      unknown
    >
    expect(createdReq.title).toBe('actividad5')
    expect(createdReq.subject_id).toBe(1)
    expect(createdReq.group_ids).toEqual([10])
    expect(createdReq.mode).toBe('exam')
    expect(createdReq.modality).toBe('team')
    expect(createdReq.time_limit_seconds).toBe(4)
  })
})

describe('edición por bloques y bloqueos (IU-012, IU-013, IU-016)', () => {
  it('bloquea evaluación y modo cuando hay entregas y permite editar información general', async () => {
    const user = userEvent.setup()
    renderPage('/teacher/activities/1')

    expect(
      await screen.findByText('Cada bloque se guarda por separado.'),
    ).toBeVisible()
    expect(
      screen.getByText(
        /La asignatura está bloqueada porque la actividad ya tiene entregas/,
      ),
    ).toBeVisible()

    const title = screen.getByLabelText('Título')
    await user.clear(title)
    await user.type(title, 'actividad1 actualizada')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Cambios guardados.')).toBeVisible()
    expect(sent('patch', '/activities/1')?.data).toEqual({
      title: 'actividad1 actualizada',
      statement: 'Enunciado 1',
    })

    await user.click(screen.getByRole('button', { name: 'Evaluación' }))
    expect(
      await screen.findByText(
        'La configuración está bloqueada porque la actividad ya tiene entregas.',
      ),
    ).toBeVisible()
    expect(screen.getByLabelText('Límite de tiempo por caso')).toBeDisabled()
    expect(screen.getByLabelText('Límite de memoria')).toBeDisabled()
  })

  it('permite ampliar el cierre de un examen abierto sin duplicar guardar y avisa de cambios sin guardar', async () => {
    const user = userEvent.setup()
    renderPage('/teacher/activities/2?step=availability')

    expect(
      await screen.findByText(
        'El examen ya se ha abierto y su configuración de disponibilidad está bloqueada.',
      ),
    ).toBeVisible()
    expect(screen.getByLabelText('Apertura')).toBeDisabled()
    expect(screen.getByLabelText('Cierre vigente')).toBeDisabled()
    expect(screen.getByLabelText('Modalidad')).toBeDisabled()
    expect(
      screen.queryByRole('button', { name: 'Guardar' }),
    ).not.toBeInTheDocument()

    const extendCard = screen
      .getByRole('heading', { name: 'Ampliar el cierre' })
      .closest('form')!
    const later = new Date(Date.now() + 25 * 3600_000)
    await user.click(within(extendCard).getByLabelText('Nuevo cierre'))
    const grid = await screen.findByRole('grid')
    const dayNum = String(later.getDate())
    await user.click(
      within(grid).getAllByRole('button', {
        name: new RegExp(`, ${dayNum} de `),
      })[0],
    )
    fireEvent.change(screen.getByLabelText('Hora'), {
      target: { value: '23:55' },
    })
    await user.click(within(extendCard).getByLabelText('Nuevo cierre'))

    await user.click(
      within(extendCard).getByRole('button', { name: 'Ampliar cierre' }),
    )

    expect(await screen.findByText('Cierre del examen ampliado.')).toBeVisible()
    expect(sent('post', '/activities/2/extend-close')).toBeDefined()

    // Comprobar diálogo de cambios sin guardar en edición
    await user.click(
      screen.getByRole('button', { name: /Información general/ }),
    )
    const titleInput = await screen.findByLabelText('Título')
    await user.type(titleInput, ' modificado')
    await user.click(screen.getByRole('button', { name: /Evaluación/ }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('Cambios sin guardar')).toBeVisible()
    await user.click(
      within(dialog).getByRole('button', { name: 'Descartar cambios' }),
    )
    expect(
      await screen.findByText(
        'La configuración está bloqueada porque el examen ya se ha abierto.',
      ),
    ).toBeVisible()
  })

  it('permite guardar un cambio de solo asignatura en edición y avisa de los grupos', async () => {
    activities[2].groups = [
      { id: 10, name: 'grupoA', subject_id: 1, subject_name: 'Algoritmia' },
    ]
    const user = userEvent.setup()
    renderPage('/teacher/activities/3')

    const saveButton = await screen.findByRole('button', { name: 'Guardar' })
    expect(saveButton).toBeDisabled()

    await user.click(screen.getByLabelText('Asignatura'))
    await user.click(await screen.findByRole('option', { name: 'Estructuras' }))

    expect(
      await screen.findByText(
        'Al cambiar de asignatura se quitarán los grupos asignados actualmente.',
      ),
    ).toBeVisible()
    expect(saveButton).toBeEnabled()

    await user.click(saveButton)
    expect(await screen.findByText('Cambios guardados.')).toBeVisible()
    expect(sent('patch', '/activities/3')?.data).toEqual({
      title: 'actividad_sin_entregas',
      statement: 'Enunciado 3',
      subject_id: 2,
    })
  })

  it('permite al colaborador asignar grupos de una asignatura que no imparte', async () => {
    subjects = subjects.filter((s) => s.id !== 1)
    activities[0].my_role = 'collaborator'
    const user = userEvent.setup()
    renderPage('/teacher/activities/1?step=participants')

    await user.type(await screen.findByLabelText('Grupos asignados'), 'grupoB')
    await user.click(await screen.findByRole('option', { name: /grupoB/ }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Cambios guardados.')).toBeVisible()
    expect(sent('patch', '/activities/1')?.data).toEqual({
      group_ids: [10, 11],
    })
  })

  it('muestra el motivo correcto cuando el colaborador no puede cambiar la asignatura', async () => {
    activities[2].my_role = 'collaborator'
    renderPage('/teacher/activities/3')

    expect(
      await screen.findByText(
        /Solo un profesor de la asignatura puede cambiarla/,
      ),
    ).toBeVisible()
  })
})
