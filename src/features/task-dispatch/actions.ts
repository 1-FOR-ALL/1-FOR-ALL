import type { Department } from '../../types.ts'
import { isSubmissionProof, PROOF_LIMIT_MIB, type Proof } from './proof.ts'
import { assignedTask, managerDepartment } from './access.ts'
import { ARCHIVED_TASK_NOTICE, assignableEmployees, canManageTask, departmentProjects, findTaskUser, taskLocked } from './directory.ts'
import {
  isDate,
  pendingTaskSubmission,
  TASK_STATUSES,
  type ReviewOutcome,
  type Task,
  type TaskDraft,
  type TaskOptions,
  type TaskStatus,
  type TaskSubmission,
} from './model.ts'
import type { ApiTaskStore } from './apiStore.ts'
import type { TaskStore } from './storage.ts'

export type ActionField = keyof TaskDraft | 'status' | 'reason' | 'opinion' | 'attachment'
type ActionError = {
  ok: false
  code: 'permission' | 'validation' | 'stale' | 'storage' | 'unreadable' | 'unconfirmed'
  message: string
  field?: ActionField
}
export type TaskActionResult = { ok: true; taskId: string } | ActionError
export interface ManagerStatusChange {
  status: TaskStatus
  reason: string
}

const denied: ActionError = { ok: false, code: 'permission', message: '你沒有執行這項操作的權限。' }
const locked: ActionError = { ok: false, code: 'permission', message: ARCHIVED_TASK_NOTICE }
const stale: ActionError = { ok: false, code: 'stale', message: '任務資料已更新，請重新開啟後再操作。' }
type TaskTarget = Pick<Task, 'id' | 'revision'>

function invalid(field: ActionField, message: string): ActionError {
  return { ok: false, code: 'validation', field, message }
}

/**
 * 驗證任務草稿。existing 是編輯中的既有任務：
 * 沒換專案時不再檢查專案資格，專案和負責人都沒換時也不再檢查負責人資格——
 * 專案換部門、成員被移出後，既有任務仍要能更新標題等欄位。新增任務、換專案、改派照常檢查。
 */
export function validateTaskDraft(
  draft: TaskDraft,
  department: Department,
  existing?: Pick<Task, 'kind' | 'projectId' | 'assigneeId'>,
  options?: TaskOptions,
) {
  const title = draft.title.trim()
  if (!title) return invalid('title', '請輸入任務名稱。')
  const projectId = draft.kind === 'project' ? draft.projectId : null
  const keepsProject = existing !== undefined && existing.kind === draft.kind && existing.projectId === projectId
  const keepsAssignee = keepsProject && existing.assigneeId === draft.assigneeId
  const assignee = keepsAssignee
    ? options
      ? { id: existing.assigneeId }
      : findTaskUser(existing.assigneeId)
    : assignableEmployees(department, projectId, options).find((employee) => employee.id === draft.assigneeId)
  if (!assignee) {
    return invalid('assigneeId', projectId ? '請選擇同部門或專案成員中的負責人。' : '請選擇同部門的負責人。')
  }
  if (draft.deadline && !isDate(draft.deadline)) return invalid('deadline', '請輸入有效的截止日。')
  if (draft.kind !== 'general' && draft.kind !== 'project') return invalid('kind', '請選擇任務類型。')
  if (
    draft.kind === 'project' &&
    !keepsProject &&
    !(options?.projects ?? departmentProjects(department)).some((project) => project.id === draft.projectId)
  ) {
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

async function save(store: TaskStore, tasks: Task[], taskId: string, signal?: AbortSignal): Promise<TaskActionResult> {
  if (await store.commit({ version: 1, tasks }, signal)) return { ok: true, taskId }
  if (signal?.aborted) return stale
  const { error, readOnly } = store.getState()
  return { ok: false, code: readOnly ? 'unreadable' : 'storage', message: error }
}

export async function createTask(
  store: TaskStore | ApiTaskStore,
  actorId: number,
  draft: TaskDraft,
  signal?: AbortSignal,
): Promise<TaskActionResult> {
  if ('execute' in store) return store.execute({ action: 'create', draft }, signal)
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
  return save(store, [...store.getState().snapshot.tasks, task], task.id, signal)
}

function managerTarget(store: TaskStore, actorId: number, target: TaskTarget) {
  const task = store.getState().snapshot.tasks.find((candidate) => candidate.id === target.id)
  if (!task || !canManageTask(actorId, task)) return denied
  if (taskLocked(task)) return locked
  if (task.revision !== target.revision) return stale
  return { ok: true as const, task }
}

function saveTaskUpdate(store: TaskStore, task: Task, changes: Partial<Task>, signal?: AbortSignal) {
  const updated = { ...task, ...changes, revision: task.revision + 1 }
  const tasks = store.getState().snapshot.tasks.map((candidate) => (candidate.id === task.id ? updated : candidate))
  return save(store, tasks, task.id, signal)
}

export async function updateTask(
  store: TaskStore | ApiTaskStore,
  actorId: number,
  target: TaskTarget,
  draft: TaskDraft,
  transition?: ManagerStatusChange,
  signal?: AbortSignal,
): Promise<TaskActionResult> {
  if ('execute' in store) return store.execute({ action: 'edit', target, draft, transition }, signal)
  const current = managerTarget(store, actorId, target)
  if (!current.ok) return current
  const { task } = current
  const input = validateTaskDraft(draft, task.department, task)
  if (!input.ok) return input
  const selectedStatus = transition?.status ?? task.status
  const reassigned = input.details.assigneeId !== task.assigneeId
  if (!TASK_STATUSES.includes(selectedStatus)) return invalid('status', '請選擇有效的狀態。')
  if (selectedStatus === 'pendingReview') {
    if (!task.pendingSubmissionId) return invalid('status', '收到員工成果後才能進入待審核。')
    if (reassigned) return invalid('assigneeId', '請先結束待審核，才能更換負責人。')
  }
  if (task.status === 'pendingReview' && (selectedStatus === 'completed' || selectedStatus === 'returned')) {
    return invalid('status', '請透過主管審核通過或退回成果。')
  }
  const status = reassigned ? 'todo' : selectedStatus
  const returnReason = status === 'returned' ? (transition?.reason ?? task.returnReason ?? '').trim() : null
  if (status === 'returned' && !returnReason) return invalid('reason', '請填寫退回原因。')
  return saveTaskUpdate(
    store,
    task,
    { ...input.details, status, returnReason, pendingSubmissionId: status === 'pendingReview' ? task.pendingSubmissionId : null },
    signal,
  )
}

export async function deleteTask(
  store: TaskStore | ApiTaskStore,
  actorId: number,
  target: TaskTarget,
  signal?: AbortSignal,
): Promise<TaskActionResult> {
  if ('execute' in store) return store.execute({ action: 'delete', target }, signal)
  const current = managerTarget(store, actorId, target)
  if (!current.ok) return current
  const remaining = store.getState().snapshot.tasks.filter((task) => task.id !== current.task.id)
  return save(store, remaining, current.task.id, signal)
}

function assigneeTarget(store: TaskStore, actorId: number, target: TaskTarget) {
  const task = store.getState().snapshot.tasks.find((candidate) => candidate.id === target.id)
  if (!task || !assignedTask(task, actorId)) return denied
  if (taskLocked(task)) return locked
  if (task.revision !== target.revision) return stale
  return { ok: true as const, task }
}

export async function startTask(
  store: TaskStore | ApiTaskStore,
  actorId: number,
  target: TaskTarget,
  signal?: AbortSignal,
): Promise<TaskActionResult> {
  if ('execute' in store) return store.execute({ action: 'start', target }, signal)
  const current = assigneeTarget(store, actorId, target)
  if (!current.ok) return current
  if (current.task.status !== 'todo') return invalid('status', '這項任務目前無法開始執行。')
  return saveTaskUpdate(store, current.task, { status: 'inProgress' }, signal)
}

export async function submitTask(
  store: TaskStore | ApiTaskStore,
  actorId: number,
  target: TaskTarget,
  description: string,
  attachment: Proof | null,
  signal?: AbortSignal,
): Promise<TaskActionResult> {
  if ('execute' in store) {
    if (!description.trim()) return invalid('description', '請填寫成果說明。')
    if (attachment && !(await isSubmissionProof(attachment, 'api'))) return invalid('attachment', '請選擇有效的成果附件。')
    return store.execute({ action: 'submit', target, description, attachment }, signal)
  }
  const current = assigneeTarget(store, actorId, target)
  if (!current.ok) return current
  const { task } = current
  if (task.status !== 'inProgress' && task.status !== 'returned') return invalid('status', '這項任務目前無法送審。')
  const resultDescription = description.trim()
  if (!resultDescription) return invalid('description', '請填寫成果說明。')
  if (attachment !== null && !(await isSubmissionProof(attachment))) {
    return invalid('attachment', `請選擇有效且不超過 ${PROOF_LIMIT_MIB.demo} MiB 的 PDF、PNG 或 JPEG。`)
  }
  const latest = assigneeTarget(store, actorId, target)
  if (!latest.ok) return latest
  const submission: TaskSubmission = {
    id: crypto.randomUUID(),
    assigneeId: actorId,
    submittedAt: new Date().toISOString(),
    description: resultDescription,
    attachment,
    review: null,
  }
  return saveTaskUpdate(
    store,
    latest.task,
    {
      status: 'pendingReview',
      pendingSubmissionId: submission.id,
      returnReason: null,
      submissions: [...latest.task.submissions, submission],
    },
    signal,
  )
}

export async function reviewTask(
  store: TaskStore | ApiTaskStore,
  actorId: number,
  target: TaskTarget & { submissionId: string },
  outcome: ReviewOutcome,
  opinion: string,
  signal?: AbortSignal,
): Promise<TaskActionResult> {
  if ('execute' in store) {
    if (outcome === 'returned' && !opinion.trim()) return invalid('opinion', '請填寫退回原因。')
    return store.execute({ action: 'review', target, outcome, opinion }, signal)
  }
  const current = managerTarget(store, actorId, target)
  if (!current.ok) return current
  const { task } = current
  const submission = pendingTaskSubmission(task)
  if (!submission || submission.id !== target.submissionId) return stale
  if (outcome !== 'approved' && outcome !== 'returned') return invalid('status', '請選擇有效的審核結果。')
  const description = opinion.trim()
  if (outcome === 'returned' && !description) return invalid('opinion', '請填寫退回原因。')
  const reviewed: TaskSubmission = {
    ...submission,
    review: { reviewerId: actorId, reviewedAt: new Date().toISOString(), outcome, opinion: description },
  }
  return saveTaskUpdate(
    store,
    task,
    {
      status: outcome === 'approved' ? 'completed' : 'returned',
      pendingSubmissionId: null,
      returnReason: outcome === 'returned' ? description : null,
      submissions: [...task.submissions.slice(0, -1), reviewed],
    },
    signal,
  )
}
