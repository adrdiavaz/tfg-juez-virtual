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
import type { AccountOut } from '@/api/generated/model'
import { routeTree } from '@/routeTree.gen'

const teacher = {
  id: 100,
  username: 'prof',
  first_name: 'Prof',
  last_name: '',
  role: 'teacher',
}

const colleague = {
  id: 101,
  identifier: 'mruiz',
  email: 'marta@ejemplo.es',
  first_name: 'Marta',
  last_name: 'Ruiz',
  status: 'active' as const,
}

const student = (id: number, first_name: string, last_name: string) => ({
  id,
  identifier: `alu${id}`,
  email: `${first_name.toLowerCase()}@ejemplo.es`,
  first_name,
  last_name,
  status: 'active' as const,
})

type FakeGroup = { id: number; name: string; members: AccountOut[] }
type FakeSubject = { id: number; name: string; teachers: AccountOut[] }

let subjects: FakeSubject[]
let groups: FakeGroup[]
let pool: AccountOut[]
let subjectHasActivities = false
const requests: { method?: string; url?: string; data?: unknown }[] = []

const apiError = (status: number, detail: unknown) =>
  new AxiosError(
    'error',
    undefined,
    {} as InternalAxiosRequestConfig,
    undefined,
    { status, data: { detail } } as AxiosResponse,
  )

const summary = (g: FakeGroup) => ({
  id: g.id,
  name: g.name,
  subject_id: 1,
  subject_name: 'Algoritmia',
  member_count: g.members.length,
})

const subjectOut = (s: FakeSubject) => ({
  ...s,
  group_count: s.id === 1 ? groups.length : 0,
  student_count:
    s.id === 1
      ? new Set(groups.flatMap((g) => g.members.map((m) => m.id))).size
      : 0,
})

vi.mock('@/api/client', () => ({
  axiosInstance: { interceptors: { response: { use: vi.fn() } } },
  apiClient: async (config: AxiosRequestConfig) => {
    const method = config.method?.toLowerCase()
    requests.push({ method, url: config.url, data: config.data })
    if (config.url === '/auth/me') return teacher
    if (config.url === '/students') {
      const search = String(config.params?.search ?? '').toLowerCase()
      const items = pool.filter((s) =>
        `${s.first_name} ${s.last_name} ${s.identifier}`
          .toLowerCase()
          .includes(search),
      )
      return { items, total: items.length, page: 1, page_size: 20 }
    }
    if (config.url === '/subjects' && method === 'get')
      return subjects.map(subjectOut)
    if (config.url === '/subjects' && method === 'post') {
      if (config.data.name === 'Algoritmia') {
        throw apiError(409, { code: 'subject_name_taken' })
      }
      const created = { id: 2, name: config.data.name, teachers: [] }
      subjects.push(created)
      return subjectOut(created)
    }
    if (config.url === '/subjects/1' && method === 'patch') {
      subjects[0].name = config.data.name
      return subjectOut(subjects[0])
    }
    if (config.url === '/subjects/1' && method === 'delete') {
      if (subjectHasActivities) {
        throw apiError(409, { code: 'subject_has_activities' })
      }
      subjects = []
      return undefined
    }
    if (config.url === '/subjects/teacher-candidates') {
      const search = String(config.params?.search ?? '').toLowerCase()
      return [colleague, ...subjects[0].teachers].filter((t) =>
        `${t.first_name} ${t.last_name} ${t.identifier}`
          .toLowerCase()
          .includes(search),
      )
    }
    if (config.url === '/subjects/1/teachers' && method === 'post') {
      subjects[0].teachers.push(colleague)
      return subjectOut(subjects[0])
    }
    if (config.url === '/subjects/1/teachers/101' && method === 'delete') {
      subjects[0].teachers = subjects[0].teachers.filter((t) => t.id !== 101)
      return undefined
    }
    if (config.url === '/groups' && method === 'get') return groups.map(summary)
    if (config.url === '/groups' && method === 'post') {
      if (config.data.name === 'grupoA') {
        throw apiError(409, { code: 'group_name_taken' })
      }
      const group = { id: 9, name: config.data.name, members: [] }
      groups.push(group)
      return summary(group)
    }
    const [, id, , studentId] =
      /^\/groups\/(\d+)(\/members(?:\/(\d+))?)?$/.exec(config.url ?? '') ?? []
    const group = groups.find((g) => g.id === Number(id))!
    if (method === 'post') {
      const ids: number[] = config.data.student_ids
      group.members.push(...pool.filter((s) => ids.includes(s.id)))
    }
    if (method === 'delete') {
      group.members = group.members.filter((m) => m.id !== Number(studentId))
      return undefined
    }
    return { ...summary(group), members: group.members }
  },
}))

function renderPage(path = '/teacher/subjects/1') {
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
  pool = [
    student(1, 'Ana', 'Pérez'),
    student(2, 'Luis', 'Gómez'),
    student(3, 'Eva', 'Sanz'),
  ]
  subjects = [
    {
      id: 1,
      name: 'Algoritmia',
      teachers: [
        {
          ...colleague,
          id: 100,
          identifier: 'prof',
          first_name: 'Prof',
          last_name: '',
        },
      ],
    },
  ]
  groups = [
    { id: 1, name: 'grupoA', members: [pool[0]] },
    { id: 2, name: 'grupoC', members: [] },
  ]
  subjectHasActivities = false
  requests.length = 0
})

describe('asignaturas', () => {
  it('lista las asignaturas con sus grupos, alumnos y profesores', async () => {
    renderPage('/teacher/subjects')

    const link = await screen.findByRole('link', { name: 'Algoritmia' })

    expect(link).toHaveAttribute('href', '/teacher/subjects/1')
    expect(screen.getByText('2 grupos · 1 alumno · 1 profesor')).toBeVisible()
  })

  it('se llega desde la navegación y se abre una asignatura', async () => {
    const user = userEvent.setup()
    renderPage('/teacher/students')

    await user.click(await screen.findByRole('link', { name: 'Asignaturas' }))
    await user.click(await screen.findByRole('link', { name: 'Algoritmia' }))

    expect(await screen.findByText('Composición de grupoA')).toBeVisible()
  })

  it('indica que todavía no hay asignaturas', async () => {
    subjects = []
    renderPage('/teacher/subjects')

    expect(
      await screen.findByText('Todavía no gestionas asignaturas'),
    ).toBeVisible()
  })

  it('crea una asignatura', async () => {
    const user = userEvent.setup()
    renderPage('/teacher/subjects')

    await user.click(
      await screen.findByRole('button', { name: 'Crear asignatura' }),
    )
    await user.type(await screen.findByLabelText('Nombre'), 'Bases de datos')
    await user.click(screen.getByRole('button', { name: 'Crear asignatura' }))

    expect(
      await screen.findByText('Asignatura Bases de datos creada.'),
    ).toBeVisible()
    expect(sent('post', '/subjects')?.data).toEqual({ name: 'Bases de datos' })
  })

  it('señala una asignatura repetida y no cierra el diálogo', async () => {
    const user = userEvent.setup()
    renderPage('/teacher/subjects')

    await user.click(
      await screen.findByRole('button', { name: 'Crear asignatura' }),
    )
    await user.type(await screen.findByLabelText('Nombre'), 'Algoritmia')
    await user.click(screen.getByRole('button', { name: 'Crear asignatura' }))

    expect(
      await screen.findByText('Ya existe una asignatura con este nombre.'),
    ).toBeVisible()
  })

  it('renombra una asignatura', async () => {
    const user = userEvent.setup()
    renderPage('/teacher/subjects')

    await user.click(
      await screen.findByRole('button', { name: 'Acciones de Algoritmia' }),
    )
    await user.click(await screen.findByRole('menuitem', { name: /Editar/ }))
    const name = await screen.findByLabelText('Nombre')
    await user.clear(name)
    await user.type(name, 'Estructuras')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(
      await screen.findByText('Asignatura renombrada a Estructuras.'),
    ).toBeVisible()
    expect(sent('patch', '/subjects/1')?.data).toEqual({ name: 'Estructuras' })
  })

  it('elimina una asignatura tras confirmar y avisa de sus grupos', async () => {
    const user = userEvent.setup()
    renderPage('/teacher/subjects')

    await user.click(
      await screen.findByRole('button', { name: 'Acciones de Algoritmia' }),
    )
    await user.click(await screen.findByRole('menuitem', { name: /Eliminar/ }))
    expect(
      await screen.findByText(/Se eliminarán también sus 2 grupos/),
    ).toBeVisible()
    await user.click(
      screen.getByRole('button', { name: 'Eliminar asignatura' }),
    )

    expect(
      await screen.findByText('Asignatura Algoritmia eliminada.'),
    ).toBeVisible()
    expect(sent('delete', '/subjects/1')).toBeDefined()
    expect(
      await screen.findByText('Todavía no gestionas asignaturas'),
    ).toBeVisible()
  })

  it('muestra un aviso específico si la asignatura tiene actividades asociadas al eliminarla', async () => {
    subjectHasActivities = true
    const user = userEvent.setup()
    renderPage('/teacher/subjects')

    await user.click(
      await screen.findByRole('button', { name: 'Acciones de Algoritmia' }),
    )
    await user.click(await screen.findByRole('menuitem', { name: /Eliminar/ }))
    await user.click(
      screen.getByRole('button', { name: 'Eliminar asignatura' }),
    )

    expect(
      await screen.findByText(
        'No se puede eliminar la asignatura porque tiene actividades asociadas.',
      ),
    ).toBeVisible()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('avisa si la asignatura no existe', async () => {
    renderPage('/teacher/subjects/99')

    expect(await screen.findByText(/No existe esta asignatura/)).toBeVisible()
  })
})

describe('grupos de una asignatura', () => {
  it('lista los grupos con su número de estudiantes y muestra la composición del primero', async () => {
    renderPage()

    expect(await screen.findByText('Composición de grupoA')).toBeVisible()
    expect(
      screen.getByText('1 estudiante', { selector: 'span.text-xs' }),
    ).toBeVisible()
    expect(screen.getByText('0 estudiantes')).toBeVisible()
    expect(await screen.findByText('Ana Pérez')).toBeVisible()
  })

  it('cambia de grupo', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: /grupoC/ }))

    expect(await screen.findByText('Composición de grupoC')).toBeVisible()
    expect(
      await screen.findByText(/Este grupo aún no tiene alumnos/),
    ).toBeVisible()
  })

  it('crea un grupo en la asignatura y lo selecciona', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Crear grupo' }))
    await user.type(await screen.findByLabelText('Nombre'), 'grupoD')
    await user.click(screen.getByRole('button', { name: 'Crear grupo' }))

    expect(await screen.findByText('Composición de grupoD')).toBeVisible()
    expect(sent('post', '/groups')?.data).toEqual({
      name: 'grupoD',
      subject_id: 1,
    })
  })

  it('señala un nombre repetido y no cierra el diálogo', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Crear grupo' }))
    await user.type(await screen.findByLabelText('Nombre'), 'grupoA')
    await user.click(screen.getByRole('button', { name: 'Crear grupo' }))

    expect(
      await screen.findByText(
        'Ya existe un grupo con este nombre en la asignatura.',
      ),
    ).toBeVisible()
  })

  it('añade un alumno registrado al grupo', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.type(
      await screen.findByLabelText('Añadir alumnos registrados'),
      'luis',
    )
    await user.click(await screen.findByRole('option', { name: /Luis Gómez/ }))
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(
      await screen.findByText('Luis Gómez añadido a grupoA.'),
    ).toBeVisible()
    expect(sent('post', '/groups/1/members')?.data).toEqual({
      student_ids: [2],
    })
    const rows = within(await screen.findByRole('table'))
    expect(await rows.findByText('Luis Gómez')).toBeVisible()
  })

  it('no ofrece como candidatos a los alumnos que ya están en el grupo', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.type(
      await screen.findByLabelText('Añadir alumnos registrados'),
      'ana',
    )

    expect(
      await screen.findByText('Ningún alumno coincide con la búsqueda.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('option')).toBeNull()
  })

  it('quita a un alumno del grupo y recuerda que se conservan sus entregas', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('button', {
        name: 'Quitar a Ana Pérez del grupo',
      }),
    )

    await waitFor(() =>
      expect(screen.queryByText('Ana Pérez')).not.toBeInTheDocument(),
    )
    expect(sent('delete', '/groups/1/members/1')).toBeDefined()
    expect(
      screen.getByText(
        'Quitar a un alumno del grupo no elimina sus entregas ni sus resultados.',
      ),
    ).toBeVisible()
  })

  it('indica que la asignatura todavía no tiene grupos', async () => {
    groups = []
    renderPage()

    expect(
      await screen.findByText('Esta asignatura aún no tiene grupos'),
    ).toBeVisible()
  })
})

describe('profesores de una asignatura', () => {
  it('busca a otro profesor, lo añade a la asignatura y lo quita', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('tab', { name: 'Profesores' }))
    await user.type(await screen.findByLabelText('Añadir profesor'), 'marta')
    await user.click(await screen.findByRole('option', { name: /Marta Ruiz/ }))
    await user.click(screen.getByRole('button', { name: 'Añadir profesor' }))
    expect(sent('post', '/subjects/1/teachers')?.data).toEqual({
      credential: 'mruiz',
    })
    const quit = await screen.findByRole('button', {
      name: 'Quitar a Marta Ruiz de la asignatura',
    })

    await user.click(quit)

    await waitFor(() =>
      expect(screen.queryByText('Marta Ruiz')).not.toBeInTheDocument(),
    )
  })

  it('no ofrece como candidatos a los profesores que ya gestionan la asignatura', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('tab', { name: 'Profesores' }))
    await user.type(await screen.findByLabelText('Añadir profesor'), 'prof')

    expect(
      await screen.findByText('Ningún profesor coincide con la búsqueda.'),
    ).toBeInTheDocument()
  })
})
