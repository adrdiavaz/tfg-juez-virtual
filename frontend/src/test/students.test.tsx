import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  AxiosError,
  type AxiosRequestConfig,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StudentOut } from '@/api/generated/model'
import { routeTree } from '../routeTree.gen'

const teacher = {
  id: 100,
  username: 'prof',
  first_name: 'Prof',
  last_name: '',
  role: 'teacher',
}

const fixtures = (): StudentOut[] => [
  {
    id: 1,
    identifier: 'alu1',
    email: 'ana@ejemplo.es',
    first_name: 'Ana',
    last_name: 'Pérez',
    status: 'active',
    groups: [
      { id: 1, name: 'grupoA', subject_id: 1, subject_name: 'Algoritmia' },
    ],
  },
  {
    id: 2,
    identifier: 'alu2',
    email: 'luis@ejemplo.es',
    first_name: 'Luis',
    last_name: 'Gómez',
    status: 'pending',
  },
]

let students: StudentOut[]
let invitationSent: boolean
const requests: {
  method?: string
  url?: string
  data?: unknown
  params?: Record<string, unknown>
}[] = []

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
      data: config.data,
      params: config.params,
    })
    if (config.url === '/auth/me') return teacher
    if (config.url === '/students' && method === 'get') {
      const { page = 1, page_size = 10, search, group_id } = config.params ?? {}
      const found = students
        .filter((s) => !group_id || s.groups?.some((g) => g.id === group_id))
        .filter(
          (s) =>
            !search ||
            `${s.first_name} ${s.last_name} ${s.identifier} ${s.email}`
              .toLowerCase()
              .includes(search.toLowerCase()),
        )
      return {
        items: found.slice((page - 1) * page_size, page * page_size),
        total: found.length,
        page,
        page_size,
      }
    }
    if (config.url === '/students' && method === 'post') {
      if (
        config.data.identifier === 'alu1' &&
        config.data.email === 'ana@ejemplo.es'
      ) {
        return { student: students[0], invitation_sent: null, existing: true }
      }
      if (config.data.email === 'ana@ejemplo.es') {
        throw apiError(409, { code: 'email_taken' })
      }
      const student: StudentOut = { ...config.data, id: 9, status: 'pending' }
      students.push(student)
      return { student, invitation_sent: invitationSent, existing: false }
    }
    if (config.url === '/groups')
      return [
        {
          id: 1,
          name: 'grupoA',
          subject_id: 1,
          subject_name: 'Algoritmia',
          member_count: 1,
        },
      ]
    if (config.url === '/groups/1/members/1') {
      students[0].groups = []
      return undefined
    }
    if (config.url === '/students/import') {
      const file = config.data.get('file') as File
      if (file.name === 'malo.csv') {
        throw apiError(400, {
          code: 'invalid_csv',
          errors: [
            {
              row: 3,
              field: 'email',
              code: 'invalid_email',
              identifier: 'alu7',
              email: 'roto',
            },
            { row: null, field: null, code: 'bad_header' },
          ],
        })
      }
      return {
        created: [students[1]],
        existing: [students[0]],
        invitation_not_sent: [students[1]],
      }
    }
    const [, id, action] =
      /^\/students\/(\d+)(?:\/(\w+))?$/.exec(config.url ?? '') ?? []
    const student = students.find((s) => s.id === Number(id))!
    if (action === 'invitation') return { invitation_sent: true }
    Object.assign(student, config.data)
    return { student, invitation_sent: null }
  },
}))

function renderPage(path = '/teacher/students') {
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
  return router
}

const posted = (url: string) => requests.find((r) => r.url === url)

beforeEach(() => {
  students = fixtures()
  invitationSent = true
  requests.length = 0
})

describe('gestión de alumnos', () => {
  it('lee la página y los filtros de la URL, así que sobreviven a recargar', async () => {
    renderPage('/teacher/students?page=1&q=ana&status=active&group=1')

    expect(await screen.findByText('Ana Pérez')).toBeInTheDocument()
    expect(screen.getByLabelText('Buscar alumno')).toHaveValue('ana')
    expect(
      requests.some(
        (r) =>
          r.url === '/students' &&
          r.params?.search === 'ana' &&
          r.params?.status === 'active' &&
          r.params?.group_id === 1,
      ),
    ).toBe(true)
  })

  it('escribe la búsqueda y los filtros en la URL y los quita al limpiarlos', async () => {
    const user = userEvent.setup()
    const router = renderPage()

    await user.type(await screen.findByLabelText('Buscar alumno'), 'ana')
    await waitFor(() =>
      expect(router.state.location.search).toMatchObject({ q: 'ana' }),
    )
    await user.click(screen.getByLabelText('Filtrar por estado'))
    await user.click(await screen.findByRole('option', { name: 'Activa' }))
    await waitFor(() =>
      expect(router.state.location.search).toEqual({
        q: 'ana',
        status: 'active',
      }),
    )

    await user.clear(screen.getByLabelText('Buscar alumno'))
    await user.click(screen.getByLabelText('Filtrar por estado'))
    await user.click(
      await screen.findByRole('option', { name: 'Todos los estados' }),
    )

    await waitFor(() => expect(router.state.location.search).toEqual({}))
  })

  it('ignora parámetros inválidos en la URL', async () => {
    renderPage('/teacher/students?page=-3&status=raro&group=x')

    expect(await screen.findByText('Ana Pérez')).toBeInTheDocument()
  })

  it('lista a los alumnos y ofrece reenviar la invitación solo a los pendientes', async () => {
    const user = userEvent.setup()
    renderPage()

    expect(await screen.findByText('Ana Pérez')).toBeInTheDocument()
    const actionsOf = async (name: string) => {
      await user.click(
        screen.getByRole('button', { name: `Acciones de ${name}` }),
      )
      const items = await screen.findAllByRole('menuitem')
      const labels = items.map((item) => item.textContent?.trim())
      await user.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
      return labels
    }

    expect(await actionsOf('Ana Pérez')).toEqual(['Editar'])
    expect(await actionsOf('Luis Gómez')).toEqual([
      'Editar',
      'Reenviar invitación',
    ])
  })

  it('muestra los grupos de cada alumno y filtra por grupo', async () => {
    const user = userEvent.setup()
    renderPage()

    expect(await screen.findByText('Algoritmia · grupoA')).toBeVisible()
    await user.click(screen.getByLabelText('Filtrar por grupo'))
    await user.click(
      await screen.findByRole('option', { name: 'Algoritmia · grupoA' }),
    )

    await waitFor(() =>
      expect(screen.queryByText('Luis Gómez')).not.toBeInTheDocument(),
    )
    expect(screen.getByText('Ana Pérez')).toBeVisible()
    expect(
      requests.some((r) => r.url === '/students' && r.params?.group_id === 1),
    ).toBe(true)
  })

  it('retira al alumno de un grupo al editarlo sin guardar sus datos', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('button', { name: 'Acciones de Ana Pérez' }),
    )
    await user.click(await screen.findByRole('menuitem', { name: 'Editar' }))
    await user.click(
      await screen.findByRole('checkbox', { name: 'Algoritmia · grupoA' }),
    )
    await user.click(
      screen.getByRole('button', { name: 'Retirar de Algoritmia · grupoA' }),
    )

    expect(
      await screen.findByText('Alumno retirado de los grupos seleccionados.'),
    ).toBeVisible()
    expect(posted('/groups/1/members/1')?.method).toBe('delete')
    expect(posted('/students/1')).toBeUndefined()
    expect(
      screen.queryByRole('checkbox', { name: 'Algoritmia · grupoA' }),
    ).toBeNull()
  })

  it('busca en el servidor', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.type(await screen.findByLabelText('Buscar alumno'), 'luis')

    await waitFor(() =>
      expect(screen.queryByText('Ana Pérez')).not.toBeInTheDocument(),
    )
    expect(screen.getByText('Luis Gómez')).toBeVisible()
  })

  it('reenvía la invitación desde la fila', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('button', { name: 'Acciones de Luis Gómez' }),
    )
    await user.click(
      await screen.findByRole('menuitem', { name: 'Reenviar invitación' }),
    )

    expect(
      await screen.findByText('Invitación reenviada a alu2.'),
    ).toBeVisible()
    expect(posted('/students/2/invitation')?.method).toBe('post')
  })

  it('edita los datos de un alumno', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('button', { name: 'Acciones de Ana Pérez' }),
    )
    await user.click(await screen.findByRole('menuitem', { name: 'Editar' }))
    const name = await screen.findByLabelText('Nombre')
    await user.clear(name)
    await user.type(name, 'Anabel')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByText('Anabel Pérez')).toBeVisible()
    expect(posted('/students/1')?.method).toBe('patch')
  })

  describe('registro', () => {
    async function fill(
      identifier: string,
      email = 'eva@ejemplo.es',
      group?: string,
    ) {
      const user = userEvent.setup()
      await user.click(
        await screen.findByRole('button', { name: 'Registrar alumno' }),
      )
      await user.type(await screen.findByLabelText('Nombre'), 'Eva')
      await user.type(screen.getByLabelText('Apellidos'), 'Sanz')
      await user.type(
        screen.getByLabelText('Identificador o nombre de usuario'),
        identifier,
      )
      await user.type(screen.getByLabelText('Correo electrónico'), email)
      if (group) {
        await user.click(
          screen.getByLabelText('Añadir a mis grupos (opcional)'),
        )
        await user.click(await screen.findByRole('option', { name: group }))
        await user.tab()
      }
      await user.click(
        screen.getByRole('button', { name: 'Registrar y enviar invitación' }),
      )
    }

    it('no llama al servidor si faltan datos', async () => {
      const user = userEvent.setup()
      renderPage()

      await user.click(
        await screen.findByRole('button', { name: 'Registrar alumno' }),
      )
      await user.click(
        await screen.findByRole('button', {
          name: 'Registrar y enviar invitación',
        }),
      )

      expect(await screen.findByText('Introduce el nombre.')).toBeVisible()
      expect(posted('/students')?.method).not.toBe('post')
    })

    it('crea la cuenta y avisa de la invitación', async () => {
      renderPage()
      await fill('alu9')

      expect(
        await screen.findByText(
          'Cuenta creada. Invitación enviada a eva@ejemplo.es.',
        ),
      ).toBeVisible()
      expect(await screen.findByText('Eva Sanz')).toBeVisible()
    })

    it('avisa si la invitación no se pudo enviar y permite reenviarla', async () => {
      invitationSent = false
      renderPage()
      await fill('alu9')

      expect(
        await screen.findByText(
          /se ha creado, pero la invitación no se ha enviado/,
        ),
      ).toBeVisible()
      expect(
        screen.getByRole('button', { name: 'Reenviar invitación' }),
      ).toBeVisible()
    })

    it('indica que la cuenta ya existe sin modificarla', async () => {
      renderPage()
      await fill('alu1', 'ana@ejemplo.es')

      expect(
        await screen.findByText('Este alumno ya tiene cuenta'),
      ).toBeVisible()
      expect(screen.getByText('alu1 · ana@ejemplo.es')).toBeVisible()
    })

    it('añade al alumno a los grupos elegidos', async () => {
      renderPage()
      await fill('alu9', 'eva@ejemplo.es', 'Algoritmia · grupoA')

      expect(await screen.findByText('Eva Sanz')).toBeVisible()
      const registration = requests.find(
        (r) => r.url === '/students' && r.method === 'post',
      )!
      expect((registration.data as { group_ids: number[] }).group_ids).toEqual([
        1,
      ])
    })

    it('añade una cuenta existente a los grupos que se elijan después', async () => {
      const user = userEvent.setup()
      renderPage()
      await fill('alu1', 'ana@ejemplo.es')
      await screen.findByText('Este alumno ya tiene cuenta')

      await user.click(screen.getByLabelText('Añadir a mis grupos'))
      await user.click(
        await screen.findByRole('option', { name: 'Algoritmia · grupoA' }),
      )
      await user.tab()
      await user.click(
        screen.getByRole('button', { name: 'Añadir a Algoritmia · grupoA' }),
      )

      expect(
        await screen.findByText('Se ha añadido a Algoritmia · grupoA.'),
      ).toBeVisible()
      const calls = requests.filter(
        (r) => r.url === '/students' && r.method === 'post',
      )
      expect((calls[1].data as { group_ids: number[] }).group_ids).toEqual([1])
    })

    it('señala el campo ocupado por otra cuenta', async () => {
      renderPage()
      await fill('alu9', 'ana@ejemplo.es')

      expect(
        await screen.findByText('Este correo ya pertenece a otra cuenta.'),
      ).toBeVisible()
    })
  })

  describe('importación CSV', () => {
    const upload = async (name: string) => {
      const user = userEvent.setup()
      renderPage('/teacher/students/import')
      await user.upload(
        await screen.findByLabelText('Archivo CSV'),
        new File(['x'], name, { type: 'text/csv' }),
      )
      await user.click(screen.getByRole('button', { name: 'Importar alumnos' }))
    }

    it('se llega desde el listado', async () => {
      const user = userEvent.setup()
      renderPage()

      await user.click(
        await screen.findByRole('link', { name: /Importar CSV/ }),
      )

      expect(
        await screen.findByRole('heading', {
          name: 'Importar alumnos desde CSV',
        }),
      ).toBeVisible()
    })

    it('no permite importar sin elegir archivo', async () => {
      renderPage('/teacher/students/import')

      expect(
        await screen.findByRole('button', { name: 'Importar alumnos' }),
      ).toBeDisabled()
    })

    it('lista cada error con su fila y su alumno cuando rechaza el archivo', async () => {
      await upload('malo.csv')

      expect(await screen.findByText(/Archivo rechazado/)).toBeVisible()
      expect(screen.getByText('alu7')).toBeVisible()
      expect(screen.getByText('roto')).toBeVisible()
      expect(screen.getByText('El correo no es válido.')).toBeVisible()
      expect(
        screen.getByText(/La primera línea debe ser: identificador/),
      ).toBeVisible()
    })

    it('muestra el resumen con las invitaciones sin enviar', async () => {
      await upload('bien.csv')

      expect(await screen.findByText('Importación completada')).toBeVisible()
      expect(screen.getByText(/1 cuenta creada/)).toBeVisible()
      expect(screen.getByText(/Luis Gómez \(alu2\)/)).toBeVisible()
    })
  })
})
