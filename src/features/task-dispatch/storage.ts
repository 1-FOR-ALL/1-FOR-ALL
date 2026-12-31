import { departmentLabels } from '../../types.ts'
import { isProof } from './proof.ts'
import { demoTaskSnapshot } from './demo.ts'
import { findTaskUser } from './directory.ts'
import { isDate, TASK_STATUSES, type Task, type TaskSnapshot, type TaskStatus, type TaskSubmission } from './model.ts'

export const TASK_STORAGE_KEY = 'eip.taskDispatch.v1'

export interface TaskState {
  /** 同一帳號暫時斷線時，讓編輯視窗保留草稿。統計和異動只用 snapshot。 */
  lastSnapshot?: TaskSnapshot
  optionsLoading?: boolean
  optionsError?: string
  snapshot: TaskSnapshot
  error: string
  readOnly: boolean
}

export interface StoredTasks {
  revision: string
  snapshot: TaskSnapshot
}

export interface TaskPersistence {
  read: () => Promise<unknown>
  write: (previousRevision: string | null, entry: StoredTasks, signal?: AbortSignal) => Promise<boolean>
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonblank(value: unknown): value is string {
  return typeof value === 'string' && Boolean(value.trim())
}

function isTimestamp(value: unknown) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

function isSubmission(value: unknown): value is TaskSubmission {
  if (
    !isObject(value) ||
    !isNonblank(value.id) ||
    !isTimestamp(value.submittedAt) ||
    !isNonblank(value.description) ||
    (value.attachment !== null && !isProof(value.attachment))
  )
    return false
  const assignee = typeof value.assigneeId === 'number' ? findTaskUser(value.assigneeId) : undefined
  // 繳交的人不比對部門和角色：專案任務可以指派給專案裡其他部門的成員，也可以指派給主管
  if (!assignee) return false
  const review = value.review
  if (review === null) return true
  if (!isObject(review) || !isTimestamp(review.reviewedAt) || typeof review.opinion !== 'string') return false
  const reviewer = typeof review.reviewerId === 'number' ? findTaskUser(review.reviewerId) : undefined
  // 審核的人通常是任務所屬部門的主管；指派給主管的專案任務由專案擁有者審核，擁有者可能不在這個部門。
  // 所以只要求不是員工；誰能審核在寫入時由 canManageTask 檢查。
  return (
    reviewer !== undefined &&
    reviewer.role !== 'employee' &&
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
  if (!assignee || typeof value.department !== 'string' || !(value.department in departmentLabels)) return false
  const department = value.department as Task['department']
  // 一般任務的負責人必須是同部門的員工。專案任務只能指派給該專案成員（含跨部門成員、主管和管理員）。
  // 新增、改派或更換專案時由 validateTaskDraft 檢查成員資格。載入時略過這項檢查，讓負責人被移出專案後仍可載入既有任務。
  if (value.kind === 'general' && (assignee.role !== 'employee' || assignee.department !== department)) return false
  if (
    value.kind === 'general'
      ? value.projectId !== null
      : // 專案是否還存在不在載入時檢查：專案被封存或刪除後，引用它的任務仍要能載入（清單顯示「—」），
        // 否則整份任務資料會變成唯讀。新增、編輯時由 validateTaskDraft 檢查專案。
        value.kind !== 'project' || !isNonblank(value.projectId)
  )
    return false
  if (value.status === 'returned' ? !isNonblank(value.returnReason) : value.returnReason !== null) return false
  if (!value.submissions.every((submission) => isSubmission(submission))) return false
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

export function isStoredTasks(value: unknown): value is StoredTasks {
  return isObject(value) && isNonblank(value.revision) && isSnapshot(value.snapshot)
}

export function parseLegacyTaskSnapshot(raw: string): TaskSnapshot {
  const value: unknown = JSON.parse(raw)
  if (!isSnapshot(value)) throw new Error('Invalid task snapshot')
  return value
}

function readOnlyState(): TaskState {
  return {
    snapshot: demoTaskSnapshot(),
    error: '無法讀取本機任務資料，目前顯示唯讀的示範任務。',
    readOnly: true,
  }
}

export function createTaskStore(persistence: TaskPersistence) {
  let revision: string | null = null
  let state: TaskState = { snapshot: demoTaskSnapshot(), error: '', readOnly: true }
  let reading = Promise.resolve()
  const listeners = new Set<() => void>()

  function publish(next: TaskState) {
    state = next
    listeners.forEach((listener) => listener())
  }

  async function read(message = '', retainCurrent = false) {
    const previousRevision = revision
    try {
      const entry = await persistence.read()
      // A local write may have committed after this read started.
      if (previousRevision !== revision) return
      if (entry === null || isStoredTasks(entry)) {
        const nextRevision = entry?.revision ?? null
        const unchanged = !state.readOnly && nextRevision === revision
        if (unchanged && state.error === message && !retainCurrent) return
        const snapshot = retainCurrent && unchanged ? state.snapshot : (entry?.snapshot ?? demoTaskSnapshot())
        revision = nextRevision
        publish({
          snapshot,
          error: message,
          readOnly: false,
        })
        return
      }
    } catch {
      // Keep the unreadable record untouched.
    }
    if (previousRevision === revision) publish(readOnlyState())
  }

  function queueRead(message = '', retainCurrent = false) {
    reading = reading.then(() => read(message, retainCurrent))
    return reading
  }

  return {
    getState: () => state,
    reload: () => queueRead(),
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    async commit(snapshot: TaskSnapshot, signal?: AbortSignal) {
      if (state.readOnly || signal?.aborted) return false
      const entry = { revision: crypto.randomUUID(), snapshot }
      try {
        if (await persistence.write(revision, entry, signal)) {
          revision = entry.revision
          publish({ snapshot, error: '', readOnly: false })
          return true
        }
        if (!signal?.aborted) await queueRead('任務資料已由其他分頁更新，請確認後重試。')
      } catch {
        if (!signal?.aborted) await queueRead('無法儲存任務資料，請重試。', true)
      }
      return false
    },
  }
}

export type TaskStore = ReturnType<typeof createTaskStore>
