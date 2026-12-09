import type { Department } from '../../types.ts'
import { isSubmissionProof, type Proof } from './proof.ts'
import { employeeTask, managerDepartment } from './access.ts'
import { departmentProjects, findTaskUser } from './directory.ts'
import { isDate, TASK_STATUSES, type ReviewOutcome, type Task, type TaskDraft, type TaskStatus, type TaskSubmission } from './model.ts'
import type { TaskStore } from './storage.ts'

export type ActionField = keyof TaskDraft | 'status' | 'reason' | 'opinion' | 'attachment'
type ActionError = {
  ok: false
  code: 'permission' | 'validation' | 'stale' | 'storage' | 'unreadable'
  message: string
  field?: ActionField
}
export type TaskActionResult = { ok: true; taskId: string } | ActionError
export interface ManagerStatusChange {
  status: TaskStatus
  reason: string
}

const denied: ActionError = { ok: false, code: 'permission', message: '你沒有執行這項操作的權限。' }
const stale: ActionError = { ok: false, code: 'stale', message: '任務資料已更新，請重新開啟後再操作。' }
type TaskTarget = Pick<Task, 'id' | 'revision'>

function invalid(field: ActionField, message: string): ActionError {
  return { ok: false, code: 'validation', field, message }
}

export function validateTaskDraft(draft: TaskDraft, department: Department) {
  const title = draft.title.trim()
  if (!title) return invalid('title', '請輸入任務名稱。')
  const assignee = findTaskUser(draft.assigneeId)
  if (assignee?.role !== 'employee' || assignee.department !== department) {
    return invalid('assigneeId', '請選擇同部門的負責人。')
  }
  if (draft.deadline && !isDate(draft.deadline)) return invalid('deadline', '請輸入有效的截止日。')
  if (draft.kind !== 'general' && draft.kind !== 'project') return invalid('kind', '請選擇任務類型。')
  if (draft.kind === 'project' && !departmentProjects(department).some((project) => project.id === draft.projectId)) {
    return invalid('projectId', '請選擇所屬專案。')
  }
  return {
    ok: true as const,
    details: {
      title,
      description: draft.description.trim(),
      assigneeId: assignee.id,
      deadline: draft.deadline || null,
      kind: draft.kind,
      projectId: draft.kind === 'project' ? draft.projectId : null,
    },
  }
}

function save(store: TaskStore, tasks: Task[], taskId: string): TaskActionResult {
  if (store.commit({ version: 1, tasks })) return { ok: true, taskId }
  const { error, readOnly } = store.getState()
  return { ok: false, code: readOnly ? 'unreadable' : 'storage', message: error }
}

export function createTask(store: TaskStore, actorId: number, draft: TaskDraft): TaskActionResult {
  const department = managerDepartment(actorId)
  if (!department) return denied
  const input = validateTaskDraft(draft, department)
  if (!input.ok) return input
  const task: Task = {
    ...input.details,
    id: crypto.randomUUID(),
    revision: 0,
    department,
    status: 'todo',
    pendingSubmissionId: null,
    returnReason: null,
    submissions: [],
  }
  return save(store, [...store.getState().snapshot.tasks, task], task.id)
}

function managerTarget(store: TaskStore, actorId: number, target: TaskTarget) {
  const task = store.getState().snapshot.tasks.find((candidate) => candidate.id === target.id)
  if (!task || managerDepartment(actorId) !== task.department) return denied
  if (task.revision !== target.revision) return stale
  return { ok: true as const, task }
}

function saveTaskUpdate(store: TaskStore, task: Task, changes: Partial<Task>) {
  const updated = { ...task, ...changes, revision: task.revision + 1 }
  const tasks = store.getState().snapshot.tasks.map((candidate) => (candidate.id === task.id ? updated : candidate))
  return save(store, tasks, task.id)
}

export function updateTask(
  store: TaskStore,
  actorId: number,
  target: TaskTarget,
  draft: TaskDraft,
  transition?: ManagerStatusChange,
): TaskActionResult {
  const current = managerTarget(store, actorId, target)
  if (!current.ok) return current
  const { task } = current
  const input = validateTaskDraft(draft, task.department)
  if (!input.ok) return input
  const status = transition?.status ?? task.status
  if (!TASK_STATUSES.includes(status)) return invalid('status', '請選擇有效的狀態。')
  if (status === 'pendingReview') {
    if (!task.pendingSubmissionId) return invalid('status', '收到員工成果後才能進入待審核。')
    if (input.details.assigneeId !== task.assigneeId) return invalid('assigneeId', '請先結束待審核，才能更換負責人。')
  }
  if (task.status === 'pendingReview' && (status === 'completed' || status === 'returned')) {
    return invalid('status', '請透過主管審核通過或退回成果。')
  }
  const returnReason = status === 'returned' ? (transition?.reason ?? task.returnReason ?? '').trim() : null
  if (status === 'returned' && !returnReason) return invalid('reason', '請填寫退回原因。')
  return saveTaskUpdate(store, task, {
    ...input.details,
    status,
    returnReason,
    pendingSubmissionId: status === 'pendingReview' ? task.pendingSubmissionId : null,
  })
}

export function deleteTask(store: TaskStore, actorId: number, target: TaskTarget): TaskActionResult {
  const current = managerTarget(store, actorId, target)
  if (!current.ok) return current
  const remaining = store.getState().snapshot.tasks.filter((task) => task.id !== current.task.id)
  return save(store, remaining, current.task.id)
}

function assigneeTarget(store: TaskStore, actorId: number, target: TaskTarget) {
  const task = store.getState().snapshot.tasks.find((candidate) => candidate.id === target.id)
  if (!task || !employeeTask(task, actorId)) return denied
  if (task.revision !== target.revision) return stale
  return { ok: true as const, task }
}

export function startTask(store: TaskStore, actorId: number, target: TaskTarget): TaskActionResult {
  const current = assigneeTarget(store, actorId, target)
  if (!current.ok) return current
  if (current.task.status !== 'todo') return invalid('status', '這項任務目前無法開始執行。')
  return saveTaskUpdate(store, current.task, { status: 'inProgress' })
}

export function submitTask(
  store: TaskStore,
  actorId: number,
  target: TaskTarget,
  description: string,
  attachment: Proof | null,
): TaskActionResult {
  const current = assigneeTarget(store, actorId, target)
  if (!current.ok) return current
  const { task } = current
  if (task.status !== 'inProgress' && task.status !== 'returned') return invalid('status', '這項任務目前無法送審。')
  const resultDescription = description.trim()
  if (!resultDescription) return invalid('description', '請填寫成果說明。')
  if (attachment !== null && !isSubmissionProof(attachment)) {
    return invalid('attachment', '請選擇有效且不超過 1 MiB 的 PDF、PNG 或 JPEG。')
  }
  const submission: TaskSubmission = {
    id: crypto.randomUUID(),
    assigneeId: actorId,
    submittedAt: new Date().toISOString(),
    description: resultDescription,
    attachment,
    review: null,
  }
  return saveTaskUpdate(store, task, {
    status: 'pendingReview',
    pendingSubmissionId: submission.id,
    returnReason: null,
    submissions: [...task.submissions, submission],
  })
}

export function reviewTask(
  store: TaskStore,
  actorId: number,
  target: TaskTarget & { submissionId: string },
  outcome: ReviewOutcome,
  opinion: string,
): TaskActionResult {
  const current = managerTarget(store, actorId, target)
  if (!current.ok) return current
  const { task } = current
  const submission = task.submissions.at(-1)
  if (
    task.status !== 'pendingReview' ||
    task.pendingSubmissionId !== target.submissionId ||
    submission?.id !== target.submissionId ||
    submission.review !== null
  )
    return stale
  if (outcome !== 'approved' && outcome !== 'returned') return invalid('status', '請選擇有效的審核結果。')
  const description = opinion.trim()
  if (outcome === 'returned' && !description) return invalid('opinion', '請填寫退回原因。')
  const reviewed: TaskSubmission = {
    ...submission,
    review: { reviewerId: actorId, reviewedAt: new Date().toISOString(), outcome, opinion: description },
  }
  return saveTaskUpdate(store, task, {
    status: outcome === 'approved' ? 'completed' : 'returned',
    pendingSubmissionId: null,
    returnReason: outcome === 'returned' ? description : null,
    submissions: [...task.submissions.slice(0, -1), reviewed],
  })
}
