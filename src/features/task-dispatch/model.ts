import type { Department, User } from '../../types.ts'
import type { Proof } from './proof.ts'

export const TASK_STATUS_LABELS = {
  todo: '待執行',
  inProgress: '進行中',
  pendingReview: '待審核',
  returned: '退回修改',
  completed: '已完成',
  paused: '暫停',
  cancelled: '已取消',
} as const

export type TaskStatus = keyof typeof TASK_STATUS_LABELS
export type TaskKind = 'general' | 'project'
export type ReviewOutcome = 'approved' | 'returned'

export const TASK_STATUSES = Object.keys(TASK_STATUS_LABELS) as TaskStatus[]
export const TASK_KIND_LABELS: Record<TaskKind, string> = { general: '一般任務', project: '專案任務' }

export interface TaskReview {
  reviewerId: number
  reviewedAt: string
  outcome: ReviewOutcome
  opinion: string
}

export interface TaskSubmission {
  id: string
  assigneeId: number
  submittedAt: string
  description: string
  assigneeName?: string
  attachment: Proof | { name: string; downloadPath: string } | null
  review: TaskReview | null
}

export interface Task {
  id: string
  revision: number
  remote?: {
    assigneeName: string
    projectName: string | null
    archived: boolean
    canManage: boolean
  }
  department: Department
  title: string
  description: string
  assigneeId: number
  deadline: string | null
  kind: TaskKind
  projectId: string | null
  status: TaskStatus
  pendingSubmissionId: string | null
  returnReason: string | null
  submissions: TaskSubmission[]
}

export interface TaskOptions {
  employees: User[]
  projects: { id: string; name: string; members: User[]; department: Department }[]
}

export interface TaskSnapshot {
  actor?: Pick<User, 'id' | 'role' | 'department'>
  options?: TaskOptions
  version: 1
  tasks: Task[]
}

export function pendingTaskSubmission(task: Task) {
  const submission = task.submissions.at(-1)
  return task.status === 'pendingReview' && submission && submission.id === task.pendingSubmissionId && submission.review === null
    ? submission
    : undefined
}

export interface TaskDraft {
  title: string
  description: string
  assigneeId: number | null
  deadline: string
  kind: TaskKind
  projectId: string
}

export function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const day = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value
}
