import { TASK_STATUSES, type Task, type TaskStatus } from './model.ts'

export type TaskFilter = 'all' | TaskStatus
export type SortDirection = 'asc' | 'desc'

const PAGE_SIZE = 10

export function taskDeadline(deadline: string | null) {
  return deadline?.replaceAll('-', '/') ?? '—'
}

export function taskList(tasks: Task[], filter: TaskFilter, direction: SortDirection, requestedPage: number) {
  const counts = Object.fromEntries(TASK_STATUSES.map((status) => [status, 0])) as Record<TaskFilter, number>
  counts.all = tasks.length
  for (const task of tasks) counts[task.status] += 1

  const matching = filter === 'all' ? [...tasks] : tasks.filter((task) => task.status === filter)
  matching.sort((left, right) => {
    if (left.deadline === right.deadline) return left.id.localeCompare(right.id)
    if (left.deadline === null) return 1
    if (right.deadline === null) return -1
    return direction === 'asc' ? left.deadline.localeCompare(right.deadline) : right.deadline.localeCompare(left.deadline)
  })
  const pageCount = Math.max(1, Math.ceil(matching.length / PAGE_SIZE))
  const page = Math.max(1, Math.min(requestedPage, pageCount))
  const start = (page - 1) * PAGE_SIZE
  return { rows: matching.slice(start, start + PAGE_SIZE), page, pageCount, total: matching.length, counts }
}
