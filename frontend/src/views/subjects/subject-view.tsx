import { getRouteApi, Link } from '@tanstack/react-router'
import { useListSubjectsSubjectsGet } from '@/api/generated/subjects/subjects'
import { LoadError } from '@/components/shared/load-error'
import { SubjectGroups } from '@/components/subjects/subject-groups'
import { SubjectTeachers } from '@/components/subjects/subject-teachers'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

const route = getRouteApi('/_app/teacher/subjects/$subjectId')

export function SubjectView() {
  const subjectId = Number(route.useParams().subjectId)
  const { group: groupId } = route.useSearch()
  const navigate = route.useNavigate()
  const onSelectGroup = (id: number) =>
    navigate({ search: { group: id }, replace: true })
  const query = useListSubjectsSubjectsGet()
  const subject = query.data?.find((s) => s.id === subjectId)

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link to="/teacher/subjects" />}>
              Asignaturas
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{subject?.name ?? '…'}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      {query.isError ? (
        <LoadError
          message="No se pudo cargar la asignatura."
          onRetry={() => query.refetch()}
        />
      ) : query.isPending ? (
        <div role="status" aria-label="Cargando asignatura">
          <Skeleton className="h-10" />
        </div>
      ) : !subject ? (
        <p className="py-6 text-sm text-muted-foreground">
          No existe esta asignatura o no eres uno de sus profesores.
        </p>
      ) : (
        <>
          <h1 className="text-title font-bold">{subject.name}</h1>
          <Tabs defaultValue="groups">
            <TabsList>
              <TabsTrigger value="groups">Grupos</TabsTrigger>
              <TabsTrigger value="teachers">Profesores</TabsTrigger>
            </TabsList>
            <TabsContent value="groups" className="pt-3">
              <SubjectGroups
                subject={subject}
                groupId={groupId}
                onSelect={onSelectGroup}
              />
            </TabsContent>
            <TabsContent value="teachers" className="pt-3">
              <SubjectTeachers subject={subject} />
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  )
}
