import { authorizedRequest, reportRejectedToken } from '../../auth/authApi'
import { readApiSession } from '../../auth/apiSession'
import { apiBaseUrl, ApiError, API_TIMEOUT_MS } from '../../lib/api/client'
import type { Department, User } from '../../types'
import type { ManagerStatusChange } from './actions'
import type { ReviewOutcome, Task, TaskDraft, TaskOptions, TaskStatus, TaskSubmission } from './model'
import type { Proof } from './proof'

const tasks = '/api/tasks'
const statuses = {
  todo: 'todo',
  inProgress: 'in_progress',
  pendingReview: 'pending_review',
  returned: 'returned',
  completed: 'completed',
  paused: 'paused',
  cancelled: 'cancelled',
} as const satisfies Record<TaskStatus, string>

interface SubmissionRow {
  id: string
  assignee_id: string
  assignee_name: string
  submitted_at: string
  description: string
  attachment: { file_name: string } | null
  review: { reviewer_id: string; reviewed_at: string; outcome: ReviewOutcome; opinion: string } | null
}

interface TaskRow {
  id: string
  revision: number
  title: string
  description: string
  department: Department
  kind: Task['kind']
  project_id: string | null
  project_name: string | null
  project_archived: boolean
  assignee_id: string
  assignee_name: string
  deadline: string | null
  status: (typeof statuses)[TaskStatus]
  return_reason: string | null
  can_manage: boolean
  submissions: SubmissionRow[]
}

type Person = { id: string; name: string }
interface OptionsRow {
  employees: Person[]
  projects: (Person & { members: Person[] })[]
}

export async function taskOptions(department: Department, taskId?: string, signal?: AbortSignal): Promise<TaskOptions> {
  const path = tasks + '/options' + (taskId ? '?task_id=' + encodeURIComponent(taskId) : '')
  const options = await authorizedRequest<OptionsRow>(path, { signal })
  const person = ({ id, name }: Person): User => ({ id: Number(id), name, department, role: 'employee' })
  return {
    employees: options.employees.map(person),
    projects: options.projects.map(({ id, name, members }) => ({ id: String(id), name, department, members: members.map(person) })),
  }
}

function taskOf(row: TaskRow): Task {
  const status = (Object.keys(statuses) as TaskStatus[]).find((key) => statuses[key] === row.status)
  if (!status || !Number.isSafeInteger(row.revision) || row.revision < 1) throw new Error('任務資料格式錯誤')
  // 後端按最新成果排序，畫面的待審核與成果明細都取陣列最後一筆。
  const submissions = row.submissions
    .map((item): TaskSubmission => ({
      id: String(item.id),
      assigneeId: Number(item.assignee_id),
      assigneeName: item.assignee_name,
      submittedAt: item.submitted_at,
      description: item.description,
      attachment: item.attachment && {
        name: item.attachment.file_name,
        downloadPath: tasks + '/' + row.id + '/submissions/' + item.id + '/download',
      },
      review: item.review && {
        reviewerId: Number(item.review.reviewer_id),
        reviewedAt: item.review.reviewed_at,
        outcome: item.review.outcome,
        opinion: item.review.opinion,
      },
    }))
    .reverse()
  return {
    id: String(row.id),
    revision: row.revision,
    department: row.department,
    title: row.title,
    description: row.description,
    assigneeId: Number(row.assignee_id),
    deadline: row.deadline,
    kind: row.kind,
    projectId: row.project_id === null ? null : String(row.project_id),
    status,
    pendingSubmissionId: status === 'pendingReview' ? (submissions.at(-1)?.id ?? null) : null,
    returnReason: row.return_reason,
    submissions,
    remote: {
      projectName: row.project_name,
      assigneeName: row.assignee_name,
      archived: row.project_archived,
      canManage: row.can_manage,
    },
  }
}

export async function fetchTasks(projectId?: string, signal?: AbortSignal) {
  // 專案管理示範資料用文字識別碼，不能拿來查詢或異動後端專案。
  if (projectId && !/^[1-9]\d*$/.test(projectId)) return []
  const query = projectId ? '?project_id=' + encodeURIComponent(projectId) : ''
  const rows = await authorizedRequest<TaskRow[]>(tasks + query, { signal })
  return rows.map(taskOf)
}

type Target = Pick<Task, 'id' | 'revision'>
export type TaskRequest =
  | { action: 'create'; draft: TaskDraft }
  | { action: 'edit'; target: Target; draft: TaskDraft; transition?: ManagerStatusChange }
  | { action: 'delete' | 'start'; target: Target }
  | { action: 'submit'; target: Target; description: string; attachment: Proof | null }
  | { action: 'review'; target: Target; outcome: ReviewOutcome; opinion: string }

function fields(draft: TaskDraft) {
  return {
    title: draft.title.trim(),
    description: draft.description.trim(),
    assignee_id: draft.assigneeId,
    deadline: draft.deadline || null,
    project_id: draft.kind === 'project' ? Number(draft.projectId) : null,
  }
}

// 共用 JSON 用戶端會序列化 body。此路由需要瀏覽器產生 multipart boundary。
async function submit(path: string, request: Extract<TaskRequest, { action: 'submit' }>, actorId: number, signal?: AbortSignal) {
  const base = apiBaseUrl()
  const session = readApiSession()
  if (!base || !session || session.user.id !== actorId) throw new ApiError(401, '登入狀態已變更')
  const form = new FormData()
  form.set('revision', String(request.target.revision))
  form.set('description', request.description.trim())
  const file = request.attachment
  if (file) {
    const bytes = Uint8Array.from(atob(file.data), (char) => char.charCodeAt(0))
    form.set('file', new File([bytes], file.name, { type: file.type }))
  }
  const timeout = AbortSignal.timeout(API_TIMEOUT_MS)
  const response = await fetch(base + path, {
    method: 'POST',
    body: form,
    headers: { Authorization: 'Bearer ' + session.token },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  if (response.status === 401) reportRejectedToken(session.token)
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new ApiError(response.status, '成果提交失敗', payload?.code)
  return taskOf(payload.data)
}

export async function sendTask(request: TaskRequest, actorId: number, signal?: AbortSignal) {
  if (readApiSession()?.user.id !== actorId) throw new ApiError(401, '登入狀態已變更')
  if (request.action === 'create') {
    return taskOf(await authorizedRequest<TaskRow>(tasks, { method: 'POST', body: fields(request.draft), signal }))
  }
  const path = tasks + '/' + encodeURIComponent(request.target.id)
  const revision = request.target.revision
  switch (request.action) {
    case 'edit': {
      const change = request.transition
      const body = {
        ...fields(request.draft),
        revision,
        status: change && statuses[change.status],
        reason: change?.status === 'returned' ? change.reason.trim() || undefined : undefined,
      }
      return taskOf(await authorizedRequest<TaskRow>(path, { method: 'PATCH', body, signal }))
    }
    case 'delete':
      await authorizedRequest(path + '?revision=' + revision, { method: 'DELETE', signal })
      return null
    case 'start':
      return taskOf(await authorizedRequest<TaskRow>(path + '/start', { method: 'PUT', body: { revision }, signal }))
    case 'review':
      return taskOf(
        await authorizedRequest<TaskRow>(path + '/review', {
          method: 'PUT',
          body: { revision, outcome: request.outcome, opinion: request.opinion.trim() },
          signal,
        }),
      )
    case 'submit':
      return submit(path + '/submissions', request, actorId, signal)
  }
}

export async function downloadTaskProof(path: string) {
  const { url } = await authorizedRequest<{ url: string }>(path)
  if (new URL(url).protocol !== 'https:') throw new Error('附件連結無效')
  const link = document.createElement('a')
  link.href = url
  link.rel = 'noreferrer'
  link.click()
}
