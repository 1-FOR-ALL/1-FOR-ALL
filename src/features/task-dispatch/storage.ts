import { isProof } from './proof.ts'
import { demoTaskSnapshot } from './demo.ts'
import { departmentProjects, findTaskUser } from './directory.ts'
import { isDate, TASK_STATUSES, type Task, type TaskSnapshot, type TaskStatus, type TaskSubmission } from './model.ts'

export const TASK_STORAGE_KEY = 'eip.taskDispatch.v1'

export interface TaskState {
  snapshot: TaskSnapshot
  error: string
  readOnly: boolean
}

type GetStorage = () => Pick<Storage, 'getItem' | 'setItem'>

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonblank(value: unknown): value is string {
  return typeof value === 'string' && Boolean(value.trim())
}

function isTimestamp(value: unknown) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

function isSubmission(value: unknown, department: Task['department']): value is TaskSubmission {
  if (
    !isObject(value) ||
    !isNonblank(value.id) ||
    !isTimestamp(value.submittedAt) ||
    !isNonblank(value.description) ||
    (value.attachment !== null && !isProof(value.attachment))
  )
    return false
  const assignee = typeof value.assigneeId === 'number' ? findTaskUser(value.assigneeId) : undefined
  if (assignee?.role !== 'employee' || assignee.department !== department) return false
  const review = value.review
  if (review === null) return true
  if (!isObject(review) || !isTimestamp(review.reviewedAt) || typeof review.opinion !== 'string') return false
  const reviewer = typeof review.reviewerId === 'number' ? findTaskUser(review.reviewerId) : undefined
  return (
    reviewer?.role === 'manager' &&
    reviewer.department === department &&
    (review.outcome === 'approved' || (review.outcome === 'returned' && isNonblank(review.opinion)))
  )
}

function isTask(value: unknown): value is Task {
  if (
    !isObject(value) ||
    !isNonblank(value.id) ||
    !isNonblank(value.title) ||
    !Number.isSafeInteger(value.revision) ||
    Number(value.revision) < 0 ||
    typeof value.description !== 'string' ||
    (value.deadline !== null && !isDate(value.deadline)) ||
    !TASK_STATUSES.includes(value.status as TaskStatus) ||
    !Array.isArray(value.submissions)
  )
    return false
  const assignee = typeof value.assigneeId === 'number' ? findTaskUser(value.assigneeId) : undefined
  if (assignee?.role !== 'employee' || assignee.department === null || assignee.department !== value.department) return false
  const department = assignee.department
  if (
    value.kind === 'general'
      ? value.projectId !== null
      : value.kind !== 'project' || !departmentProjects(department).some((project) => project.id === value.projectId)
  )
    return false
  if (value.status === 'returned' ? !isNonblank(value.returnReason) : value.returnReason !== null) return false
  if (!value.submissions.every((submission) => isSubmission(submission, department))) return false
  const submissions = value.submissions as TaskSubmission[]
  if (new Set(submissions.map((submission) => submission.id)).size !== submissions.length) return false
  if (value.status !== 'pendingReview') return value.pendingSubmissionId === null
  const pending = submissions.at(-1)
  return pending?.id === value.pendingSubmissionId && pending?.review === null && pending.assigneeId === assignee.id
}

function isSnapshot(value: unknown): value is TaskSnapshot {
  return (
    isObject(value) &&
    value.version === 1 &&
    Array.isArray(value.tasks) &&
    value.tasks.every(isTask) &&
    new Set(value.tasks.map((task) => task.id)).size === value.tasks.length
  )
}

function snapshotFromStorage(stored: string | null): TaskSnapshot | undefined {
  if (stored === null) return demoTaskSnapshot()
  try {
    const value: unknown = JSON.parse(stored)
    return isSnapshot(value) ? value : undefined
  } catch {
    return undefined
  }
}

function readStorage(getStorage: GetStorage) {
  try {
    const storage = getStorage()
    return { storage, stored: storage.getItem(TASK_STORAGE_KEY) }
  } catch {
    return undefined
  }
}

function readOnlyState(): TaskState {
  return {
    snapshot: demoTaskSnapshot(),
    error: '無法讀取本機任務資料，目前顯示唯讀的示範任務。',
    readOnly: true,
  }
}

export function createTaskStore(getStorage: GetStorage) {
  const initial = readStorage(getStorage)
  const initialSnapshot = initial && snapshotFromStorage(initial.stored)
  let stored = initial?.stored ?? null
  let state: TaskState = initialSnapshot ? { snapshot: initialSnapshot, error: '', readOnly: false } : readOnlyState()
  const listeners = new Set<() => void>()

  function publish(next: TaskState) {
    state = next
    listeners.forEach((listener) => listener())
  }

  return {
    getState: () => state,
    reload() {
      const current = readStorage(getStorage)
      const snapshot = current && snapshotFromStorage(current.stored)
      if (!current || !snapshot) {
        publish(readOnlyState())
        return
      }
      stored = current.stored
      publish({ snapshot, error: '', readOnly: false })
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    commit(snapshot: TaskSnapshot) {
      if (state.readOnly) return false
      const current = readStorage(getStorage)
      if (!current) {
        publish(readOnlyState())
        return false
      }
      if (current.stored !== stored) {
        const latest = snapshotFromStorage(current.stored)
        if (latest) {
          stored = current.stored
          publish({ snapshot: latest, error: '任務資料已由其他分頁更新，請確認後重試。', readOnly: false })
        } else {
          publish(readOnlyState())
        }
        return false
      }
      try {
        const serialized = JSON.stringify(snapshot)
        current.storage.setItem(TASK_STORAGE_KEY, serialized)
        stored = serialized
      } catch {
        publish({ ...state, error: '無法儲存任務資料，請重試。' })
        return false
      }
      publish({ snapshot, error: '', readOnly: false })
      return true
    },
  }
}

export type TaskStore = ReturnType<typeof createTaskStore>
