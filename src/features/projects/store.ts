import { mockUsers } from '../../mocks/users.ts'
import { departmentLabels, type User } from '../../types.ts'
import { canCreateProject, canManageProject, canSeeHistory, isArchived, projectOwnerId } from './access.ts'
import type { Project, ProjectFormErrors, ProjectFormValues, ProjectMember } from './types.ts'

/**
 * 專案清單的修改，都是純函式：輸入目前的清單，回傳新的清單或錯誤，不改動輸入。
 * 讀寫瀏覽器儲存的 store 單例在 projectStore.ts。
 */

/**
 * 一次寫入的結果。失敗時：
 * uncertain 表示請求已送出但無法確認後端有沒有完成（連線中斷、逾時、回應看不懂、5xx），只有後端模式會出現；
 * cancelled 表示使用者離開、請求被取消，畫面不顯示任何結果。
 */
export type ProjectChange =
  | { ok: true; projects: Project[]; project: Project }
  | { ok: false; error: string; fields?: ProjectFormErrors; uncertain?: true; cancelled?: true }

export const NOT_FOUND = '找不到這個專案'
export const NOT_ALLOWED = '您沒有權限執行這個操作'
export const NO_LONGER_MANAGEABLE = '這個專案已封存，或您已經不能管理它的成員'
export const MANAGE_CHANGED = '管理權限剛才變動過，請關閉後重新操作'
export const NO_MEMBERS_SELECTED = '請至少選擇一位成員'
export const ALREADY_MEMBERS = '所選的人都已經是專案成員'

/** 專案日期的合理範圍；在日期欄只打「2027」會被瀏覽器解讀成 0007 年，所以要擋下 */
export const MIN_DATE = '2000-01-01'
export const MAX_DATE = '2100-12-31'
export const DATE_OUT_OF_RANGE = '日期必須在 2000 到 2100 年之間'
const inRange = (value: string) => value >= MIN_DATE && value <= MAX_DATE

/** 名稱與說明的字數上限（去掉前後空白後的字串長度），和後端一致 */
export const MAX_NAME_LENGTH = 100
export const MAX_DESCRIPTION_LENGTH = 2000
export const NAME_TOO_LONG = '專案名稱最多 100 個字'
export const DESCRIPTION_TOO_LONG = '專案說明最多 2000 個字'

/** 真的存在的日期，YYYY-MM-DD */
export function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const day = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value
}

/** 新增和設定共用的欄位驗證；沒有錯誤時回傳空物件 */
export function validateProjectForm(values: ProjectFormValues): ProjectFormErrors {
  const errors: ProjectFormErrors = {}
  if (!values.name.trim()) errors.name = '請輸入專案名稱'
  else if (values.name.trim().length > MAX_NAME_LENGTH) errors.name = NAME_TOO_LONG
  if (values.description.trim().length > MAX_DESCRIPTION_LENGTH) errors.description = DESCRIPTION_TOO_LONG
  if (!values.department || !Object.hasOwn(departmentLabels, values.department)) errors.department = '請選擇隸屬部門'
  if (!isDate(values.startDate)) errors.startDate = '請選擇開始日'
  else if (!inRange(values.startDate)) errors.startDate = DATE_OUT_OF_RANGE
  if (!isDate(values.endDate)) errors.endDate = '請選擇結束日'
  else if (!inRange(values.endDate)) errors.endDate = DATE_OUT_OF_RANGE
  if (!errors.startDate && !errors.endDate && values.endDate < values.startDate) errors.endDate = '結束日不能早於開始日'
  return errors
}

/** 使用者改了欄位之後還要留著的錯誤：只保留原本就顯示、而且現在仍然成立的（改好的馬上消失，也不會冒出新的） */
export function remainingErrors(errors: ProjectFormErrors, values: ProjectFormValues): ProjectFormErrors {
  const found = validateProjectForm(values)
  return Object.fromEntries(Object.entries(found).filter(([field]) => field in errors))
}

function invalid(fields: ProjectFormErrors): ProjectChange {
  return { ok: false, error: Object.values(fields)[0] ?? '', fields }
}

/** 主管只能用自己的部門；管理員可以選任何部門 */
function departmentAllowed(actor: User, values: ProjectFormValues): boolean {
  return actor.role === 'admin' || (actor.role === 'manager' && actor.department === values.department)
}

/** 可以被邀請的人：全公司，包含管理員（管理員沒有部門，畫面上只能用輸入姓名挑選） */
export function invitableUsers(): User[] {
  return [...mockUsers]
}

function invitableIds(userIds: readonly number[], taken: ReadonlySet<number>): number[] {
  const invitable = new Set(invitableUsers().map((user) => user.id))
  return [...new Set(userIds)].filter((id) => invitable.has(id) && !taken.has(id))
}

function replace(projects: readonly Project[], next: Project): Project[] {
  return projects.map((project) => (project.id === next.id ? next : project))
}

export interface NewProjectInput {
  /** 新專案的 id，由呼叫端產生 */
  id: string
  values: ProjectFormValues
  /** 邀請的初始成員；建立者會被略過 */
  memberIds: readonly number[]
  /** ISO 8601 */
  now: string
}

/** 建立專案：建立者是唯一的擁有者，被邀請的人是成員 */
export function createProject(projects: readonly Project[], actor: User, input: NewProjectInput): ProjectChange {
  if (!canCreateProject(actor)) return { ok: false, error: NOT_ALLOWED }
  const fields = validateProjectForm(input.values)
  if (Object.keys(fields).length > 0) return invalid(fields)
  if (!departmentAllowed(actor, input.values)) return invalid({ department: '主管只能建立自己部門的專案' })
  if (projects.some((project) => project.id === input.id)) return { ok: false, error: '專案代號重複，請重試' }
  const members: ProjectMember[] = [
    { userId: actor.id, role: 'owner' },
    ...invitableIds(input.memberIds, new Set([actor.id])).map((userId) => ({ userId, role: 'member' as const })),
  ]
  const project: Project = {
    id: input.id,
    name: input.values.name.trim(),
    department: input.values.department as Project['department'],
    description: input.values.description.trim(),
    startDate: input.values.startDate,
    endDate: input.values.endDate,
    members,
    createdBy: actor.id,
    createdAt: input.now,
    updatedAt: input.now,
    archivedAt: null,
    archivedBy: null,
  }
  return { ok: true, projects: [...projects, project], project }
}

/** 找出未封存、而且 actor 能管理的專案 */
function manageable(projects: readonly Project[], actor: User, id: string): Project | { error: string } {
  const project = projects.find((candidate) => candidate.id === id)
  if (!project || isArchived(project)) return { error: NOT_FOUND }
  return canManageProject(actor, project) ? project : { error: NOT_ALLOWED }
}

/**
 * 修改名稱、部門、描述、起訖日；身為擁有者的主管不能把部門改成別的部門。
 * changes 只放這次要改的欄位，沒放的欄位沿用清單裡目前的值：呼叫端等待儲存的期間，
 * 其他分頁存好的欄位不會被還原。欄位驗證和部門權限檢查都對合併後的結果做。
 */
export function updateProject(
  projects: readonly Project[],
  actor: User,
  id: string,
  changes: Partial<ProjectFormValues>,
  now: string,
): ProjectChange {
  const current = manageable(projects, actor, id)
  if ('error' in current) return { ok: false, error: current.error }
  const values: ProjectFormValues = {
    name: changes.name ?? current.name,
    department: changes.department ?? current.department,
    description: changes.description ?? current.description,
    startDate: changes.startDate ?? current.startDate,
    endDate: changes.endDate ?? current.endDate,
  }
  const fields = validateProjectForm(values)
  if (Object.keys(fields).length > 0) return invalid(fields)
  if (values.department !== current.department && !departmentAllowed(actor, values)) {
    return invalid({ department: '主管不能把專案改到其他部門' })
  }
  const project: Project = {
    ...current,
    name: values.name.trim(),
    department: values.department as Project['department'],
    description: values.description.trim(),
    startDate: values.startDate,
    endDate: values.endDate,
    updatedAt: now,
  }
  return { ok: true, projects: replace(projects, project), project }
}

export function archiveProject(projects: readonly Project[], actor: User, id: string, now: string): ProjectChange {
  const current = manageable(projects, actor, id)
  if ('error' in current) return { ok: false, error: current.error }
  const project: Project = { ...current, archivedAt: now, archivedBy: actor.id }
  return { ok: true, projects: replace(projects, project), project }
}

/** 找出已封存的專案；只有管理員能復原或永久刪除 */
function archived(projects: readonly Project[], actor: User, id: string): Project | { error: string } {
  if (!canSeeHistory(actor)) return { error: NOT_ALLOWED }
  const project = projects.find((candidate) => candidate.id === id)
  return project && isArchived(project) ? project : { error: NOT_FOUND }
}

export function restoreProject(projects: readonly Project[], actor: User, id: string): ProjectChange {
  const current = archived(projects, actor, id)
  if ('error' in current) return { ok: false, error: current.error }
  const project: Project = { ...current, archivedAt: null, archivedBy: null }
  return { ok: true, projects: replace(projects, project), project }
}

/** 永久刪除已封存的專案；回傳的 project 是被刪掉的那一個 */
export function deleteProject(projects: readonly Project[], actor: User, id: string): ProjectChange {
  const current = archived(projects, actor, id)
  if ('error' in current) return { ok: false, error: current.error }
  return { ok: true, projects: projects.filter((project) => project.id !== id), project: current }
}

/** 邀請成員：已經在專案裡的人和管理員會被略過；沒選人，或選的人都加不進去時回傳錯誤 */
export function addMembers(projects: readonly Project[], actor: User, id: string, userIds: readonly number[], now: string): ProjectChange {
  const current = manageable(projects, actor, id)
  if ('error' in current) return { ok: false, error: current.error }
  const added = invitableIds(userIds, new Set(current.members.map((member) => member.userId)))
  // 有選人但都加不進去，通常是另一個分頁剛邀請過同一批人
  if (added.length === 0) return { ok: false, error: userIds.length === 0 ? NO_MEMBERS_SELECTED : ALREADY_MEMBERS }
  const project: Project = {
    ...current,
    members: [...current.members, ...added.map((userId) => ({ userId, role: 'member' as const }))],
    updatedAt: now,
  }
  return { ok: true, projects: replace(projects, project), project }
}

/** 移除成員；擁有者不能被移除 */
export function removeMember(projects: readonly Project[], actor: User, id: string, userId: number, now: string): ProjectChange {
  const current = manageable(projects, actor, id)
  if ('error' in current) return { ok: false, error: current.error }
  if (projectOwnerId(current) === userId) return { ok: false, error: '擁有者不能被移除' }
  if (!current.members.some((member) => member.userId === userId)) return { ok: false, error: '這位成員已不在專案中' }
  const project: Project = { ...current, members: current.members.filter((member) => member.userId !== userId), updatedAt: now }
  return { ok: true, projects: replace(projects, project), project }
}
