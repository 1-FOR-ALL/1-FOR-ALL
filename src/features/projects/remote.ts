import { authorizedRequest } from '../../auth/authApi'
import { ApiError } from '../../lib/api/client'
import { departmentLabels, type Department, type User } from '../../types'
import { NOT_ALLOWED, NOT_FOUND } from './store'
import type { Project, ProjectFormErrors, ProjectFormValues, ProjectMember } from './types'

/**
 * 後端 /api/projects 的呼叫（後端模式使用）。
 * 讀取：回傳轉好的資料，失敗時丟出 ApiError。
 * 寫入：把後端的回應轉成頁面看得懂的結果（RemoteResult），不丟出例外；頁面不直接看狀態碼。
 */

const BASE = '/api/projects'
const BAD_FORMAT = '伺服器回應的格式不正確'
const DEPARTMENT_CODES = Object.keys(departmentLabels) as Department[]

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isDepartment = (value: unknown): value is Department => DEPARTMENT_CODES.includes(value as Department)
const text = (value: unknown): string | undefined => (typeof value === 'string' && value ? value : undefined)

/** 後端的 bigint 以字串回傳；轉成正整數，轉不了回傳 null */
function toId(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  if (value === '') return null
  const id = Number(value)
  return Number.isInteger(id) && id > 0 ? id : null
}

function toMember(raw: unknown): ProjectMember | null {
  if (!isRecord(raw)) return null
  const userId = toId(raw.employee_id)
  if (userId === null) return null
  return {
    userId,
    role: raw.role === 'owner' ? 'owner' : 'member',
    name: text(raw.name),
    department: isDepartment(raw.department) ? raw.department : null,
  }
}

/**
 * 後端的一筆專案轉成 Project；格式不對或部門不是認得的五個代碼時回傳 null。
 * id 保持字串；員工 id 轉數字；日期原樣使用；成員依後端的順序（擁有者在前）。
 */
export function toProject(raw: unknown): Project | null {
  if (!isRecord(raw)) return null
  const { id, name, department } = raw
  if (typeof id !== 'string' && typeof id !== 'number') return null
  if (typeof name !== 'string' || !isDepartment(department)) return null
  const createdBy = toId(raw.created_by)
  if (createdBy === null || !Array.isArray(raw.members)) return null
  const members = raw.members.map(toMember)
  if (members.some((member) => member === null)) return null
  const createdAt = text(raw.created_at) ?? ''
  const archivedAt = text(raw.archived_at) ?? null
  return {
    id: String(id),
    name,
    department,
    description: typeof raw.description === 'string' ? raw.description : '',
    startDate: text(raw.start_date) ?? '',
    endDate: text(raw.end_date) ?? '',
    members: members as ProjectMember[],
    createdBy,
    createdAt,
    updatedAt: text(raw.updated_at) ?? createdAt,
    archivedAt,
    archivedBy: archivedAt === null ? null : toId(raw.archived_by),
    createdByName: text(raw.created_by_name),
    archivedByName: text(raw.archived_by_name),
    canManage: typeof raw.can_manage === 'boolean' ? raw.can_manage : undefined,
    myRole: raw.my_role === 'owner' || raw.my_role === 'member' ? raw.my_role : null,
  }
}

/** 清單：認不得的專案（例如部門不在前端的五個代碼內）略過並留下警告，不讓整份清單失敗 */
function toProjectList(raw: unknown): Project[] {
  if (!Array.isArray(raw)) throw new ApiError(0, BAD_FORMAT)
  const projects: Project[] = []
  for (const item of raw) {
    const project = toProject(item)
    if (project) projects.push(project)
    else console.warn('略過一筆無法顯示的專案', isRecord(item) ? item.id : item)
  }
  return projects
}

/** 未封存的專案：管理員看全部，其他人只看自己參與的 */
export async function fetchProjects(signal?: AbortSignal): Promise<Project[]> {
  return toProjectList(await authorizedRequest<unknown>(BASE, { signal }))
}

/** 已封存的專案（只有管理員能讀） */
export async function fetchArchivedProjects(signal?: AbortSignal): Promise<Project[]> {
  return toProjectList(await authorizedRequest<unknown>(`${BASE}/archived`, { signal }))
}

/** 通訊錄的一個人轉成 User：職等是 admin、manager 時照用，其他一律當一般員工；部門不認得時為 null */
export function toPerson(raw: unknown): User | null {
  if (!isRecord(raw) || typeof raw.name !== 'string') return null
  const id = toId(raw.id)
  if (id === null) return null
  const role = raw.job_grade === 'admin' || raw.job_grade === 'manager' ? raw.job_grade : 'employee'
  return { id, name: raw.name, role, department: isDepartment(raw.department) ? raw.department : null }
}

/** 通訊錄（GET /api/directory）：所有登入者都能讀，不含停用的帳號 */
export async function fetchDirectory(signal?: AbortSignal): Promise<User[]> {
  const raw = await authorizedRequest<unknown>('/api/directory', { signal })
  if (!Array.isArray(raw)) throw new ApiError(0, BAD_FORMAT)
  return raw.flatMap((item) => toPerson(item) ?? [])
}

/** 部門代碼 → 後端的部門 id */
type DepartmentIds = Partial<Record<Department, number>>
export const NO_DEPARTMENTS = '讀不到部門的對照資料，請稍後再試'

let departments: Promise<DepartmentIds> | null = null

/**
 * 部門對照表（GET /api/departments）：後端的部門 id 由資料庫產生，不同環境可能不同，所以不寫死在前端。
 * 用到才讀、讀到後留著（部門不因登入者而異）；讀不到時不留下失敗的結果，下次用到再重讀。
 */
async function departmentIdOf(code: Department): Promise<number> {
  if (!departments) {
    const current = authorizedRequest<unknown>('/api/departments').then((raw) => {
      if (!Array.isArray(raw)) throw new ApiError(0, BAD_FORMAT)
      const ids: DepartmentIds = {}
      for (const item of raw) {
        const id = isRecord(item) ? toId(item.id) : null
        if (isRecord(item) && isDepartment(item.name) && id !== null) ids[item.name] = id
      }
      return ids
    })
    departments = current
    current.catch(() => {
      if (departments === current) departments = null
    })
  }
  let id: number | undefined
  try {
    id = (await departments)[code]
  } catch {
    throw new ApiError(0, NO_DEPARTMENTS)
  }
  if (id === undefined) throw new ApiError(0, NO_DEPARTMENTS)
  return id
}

/** 測試用：忘掉已讀到的部門對照 */
export function forgetDepartments() {
  departments = null
}

/** 寫入失敗的結果。reload：專案的狀態可能已經被別人改變，呼叫端要重新讀取清單 */
export interface RemoteFailure {
  ok: false
  error: string
  fields?: ProjectFormErrors
  /** 請求送出後連不上、逾時、回應看不懂或後端回 5xx：無法確認後端有沒有完成 */
  uncertain?: true
  /** 使用者離開，請求被取消；畫面不顯示任何結果 */
  cancelled?: true
  /** 和 cancelled 一起出現：請求已經送出之後才被取消，後端可能照樣做完了 */
  sent?: true
  reload?: true
  /** INVALID_MEMBER：後端說不存在或已停用的員工 id */
  invalidMemberIds?: number[]
}
export type RemoteResult<T> = { ok: true; value: T } | RemoteFailure

export interface WriteOptions {
  signal?: AbortSignal
}

export const ARCHIVED = '這個專案已封存，無法修改'
export const NOT_ARCHIVED = '這個專案已經不在封存狀態'
export const OWNER_NOT_REMOVABLE = '專案擁有者不能被移除'
export const OUT_OF_DEPARTMENT = '只能選擇自己的部門'
export const END_BEFORE_START = '結束日不能早於開始日'
export const REJECTED = '送出的資料不符合後端的規則'
export const INVALID_MEMBER = '有些人已不存在或已停用'
const UNCERTAIN = '，無法確認是否已經完成，請先查看目前的專案，再決定要不要重試'
const SERVER_ERROR = '伺服器發生錯誤'
const FAILED = '操作失敗，請稍後再試'

/** 狀態 0 之中確定還沒送出請求的情況（訊息來自共用的 API 層與部門對照） */
const NOT_SENT = ['登入憑證', '尚未設定後端網址', '部門的對照資料']
const CANCELLED: RemoteFailure = { ok: false, error: '', cancelled: true }

/** 後端欄位驗證（400 的 errors 明細）的欄位名稱 → 表單欄位 */
const FORM_FIELDS: Record<string, keyof ProjectFormErrors> = {
  name: 'name',
  description: 'description',
  department_id: 'department',
  start_date: 'startDate',
  end_date: 'endDate',
}

const isAbort = (error: unknown, signal?: AbortSignal) =>
  signal?.aborted === true || (error instanceof DOMException && error.name === 'AbortError')

/** 寫入失敗的對應（design「專案的後端錯誤對應成現有的結果」） */
export function failureOf(error: unknown, signal?: AbortSignal): RemoteFailure {
  if (isAbort(error, signal)) return CANCELLED
  if (!(error instanceof ApiError)) return { ok: false, error: FAILED }
  const { status, code, message } = error
  if (status === 0) {
    // 讀不到登入憑證、部門對照時請求還沒送出；連線中斷、逾時、回應看不懂時後端可能已經完成
    if (NOT_SENT.some((part) => message.includes(part))) return { ok: false, error: message }
    return { ok: false, error: `${message}${UNCERTAIN}`, uncertain: true, reload: true }
  }
  // 後端回 5xx 時可能已經寫入
  if (status >= 500) return { ok: false, error: `${SERVER_ERROR}${UNCERTAIN}`, uncertain: true, reload: true }
  // 登出與導向登入頁由共用登入狀態處理，這裡只負責提示
  if (status === 401) return { ok: false, error: '登入已失效，請重新登入' }
  if (code === 'OUT_OF_SCOPE') return { ok: false, error: OUT_OF_DEPARTMENT, fields: { department: OUT_OF_DEPARTMENT } }
  if (code === 'INVALID_PERIOD') return { ok: false, error: END_BEFORE_START, fields: { endDate: END_BEFORE_START } }
  if (code === 'PROJECT_ARCHIVED') return { ok: false, error: ARCHIVED, reload: true }
  if (code === 'NOT_ARCHIVED') return { ok: false, error: NOT_ARCHIVED, reload: true }
  if (code === 'OWNER_NOT_REMOVABLE') return { ok: false, error: OWNER_NOT_REMOVABLE }
  if (code === 'INVALID_MEMBER') {
    const ids = Array.isArray(error.data?.employee_ids) ? error.data.employee_ids.flatMap((id) => toId(id) ?? []) : []
    return { ok: false, error: INVALID_MEMBER, invalidMemberIds: ids }
  }
  if (status === 403) return { ok: false, error: NOT_ALLOWED, reload: true }
  if (status === 404) return { ok: false, error: NOT_FOUND, reload: true }
  if (status === 400 && error.errors.length > 0) {
    const fields: ProjectFormErrors = {}
    for (const item of error.errors) {
      const field = FORM_FIELDS[item.field]
      if (field && !fields[field]) fields[field] = item.message
    }
    return Object.keys(fields).length > 0 ? { ok: false, error: REJECTED, fields } : { ok: false, error: REJECTED }
  }
  return { ok: false, error: message || FAILED }
}

type Method = 'POST' | 'PUT' | 'PATCH' | 'DELETE'

/** 送出一個回傳整個專案的寫入；回應看不懂時當成無法確認 */
async function writeProject(path: string, method: Method, body: unknown, signal?: AbortSignal): Promise<RemoteResult<Project>> {
  try {
    const project = toProject(await authorizedRequest<unknown>(path, { method, body, signal }))
    return project ? { ok: true, value: project } : failureOf(new ApiError(0, BAD_FORMAT))
  } catch (error) {
    const failure = failureOf(error, signal)
    return failure.cancelled ? { ...failure, sent: true } : failure
  }
}

const pathOf = (id: string) => `${BASE}/${encodeURIComponent(id)}`

/** 新增專案；memberIds 不含建立者（後端自動把建立者設成擁有者） */
export async function createProject(
  values: ProjectFormValues,
  memberIds: readonly number[],
  { signal }: WriteOptions = {},
): Promise<RemoteResult<Project>> {
  if (signal?.aborted) return CANCELLED
  let departmentId: number
  try {
    departmentId = await departmentIdOf(values.department as Department)
  } catch (error) {
    return failureOf(error, signal)
  }
  if (signal?.aborted) return CANCELLED
  const body = {
    name: values.name.trim(),
    description: values.description.trim(),
    department_id: departmentId,
    start_date: values.startDate,
    end_date: values.endDate,
    member_ids: [...new Set(memberIds)],
  }
  return writeProject(BASE, 'POST', body, signal)
}

/** 修改專案設定：只送 changes 裡有的欄位；部門代碼換成後端的部門 id */
export async function updateProject(
  id: string,
  changes: Partial<ProjectFormValues>,
  { signal }: WriteOptions = {},
): Promise<RemoteResult<Project>> {
  if (signal?.aborted) return CANCELLED
  const body: Record<string, unknown> = {}
  if (changes.name !== undefined) body.name = changes.name.trim()
  if (changes.description !== undefined) body.description = changes.description.trim()
  if (changes.startDate !== undefined) body.start_date = changes.startDate
  if (changes.endDate !== undefined) body.end_date = changes.endDate
  if (changes.department) {
    try {
      body.department_id = await departmentIdOf(changes.department)
    } catch (error) {
      return failureOf(error, signal)
    }
    if (signal?.aborted) return CANCELLED
  }
  return writeProject(pathOf(id), 'PATCH', body, signal)
}

export async function addMembers(id: string, userIds: readonly number[], { signal }: WriteOptions = {}): Promise<RemoteResult<Project>> {
  if (signal?.aborted) return CANCELLED
  return writeProject(`${pathOf(id)}/members`, 'POST', { member_ids: [...new Set(userIds)] }, signal)
}

/** 移除成員；後端說「這個人不是成員」時當成已經移除（reload 讓呼叫端重新讀取） */
export async function removeMember(id: string, userId: number, { signal }: WriteOptions = {}): Promise<RemoteResult<{ gone: boolean }>> {
  if (signal?.aborted) return CANCELLED
  try {
    await authorizedRequest<unknown>(`${pathOf(id)}/members/${userId}`, { method: 'DELETE', signal })
    return { ok: true, value: { gone: false } }
  } catch (error) {
    if (!isAbort(error, signal) && error instanceof ApiError && error.status === 404 && error.message === 'Member not found') {
      return { ok: true, value: { gone: true } }
    }
    return failureOf(error, signal)
  }
}

/** 封存、永久刪除：後端不回傳專案 */
async function writeOnly(path: string, method: Method, signal?: AbortSignal): Promise<RemoteResult<null>> {
  if (signal?.aborted) return CANCELLED
  try {
    await authorizedRequest<unknown>(path, { method, signal })
    return { ok: true, value: null }
  } catch (error) {
    return failureOf(error, signal)
  }
}

export const archiveProject = (id: string, { signal }: WriteOptions = {}) => writeOnly(`${pathOf(id)}/archive`, 'PUT', signal)
export const deleteProject = (id: string, { signal }: WriteOptions = {}) => writeOnly(pathOf(id), 'DELETE', signal)

export async function restoreProject(id: string, { signal }: WriteOptions = {}): Promise<RemoteResult<Project>> {
  if (signal?.aborted) return CANCELLED
  return writeProject(`${pathOf(id)}/restore`, 'PUT', undefined, signal)
}
