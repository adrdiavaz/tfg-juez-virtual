export const countLabel = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`

export const studentsLabel = (count: number) =>
  countLabel(count, 'estudiante', 'estudiantes')

export const groupLabel = (group: { name: string; subject_name: string }) =>
  `${group.subject_name} · ${group.name}`
