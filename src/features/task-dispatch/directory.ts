import type { Task, TaskOptions } from './model.ts'
import { mockUsers } from '../../mocks/users.ts'
import { departmentLabels, type Department } from '../../types.ts'
import {
  departmentProjects as managedProjects,
  isProjectArchived,
  projectMemberIds,
  projectOwnerId,
  projectName as managedProjectName,
} from '../projects/api.ts'

export function findTaskUser(id: number | null) {
  return mockUsers.find((user) => user.id === id)
}

export function departmentEmployees(department: Department) {
  return mockUsers.filter((user) => user.role === 'employee' && user.department === department)
}

/**
 * 可以當任務負責人的人。一般任務：部門的員工。
 * 專案任務：部門的員工，加上這個專案的成員（包含擁有者）裡其他部門的員工、各部門的主管和管理員，
 * 排在部門員工後面，管理員排最後。操作者本人只要是成員就可以選（擁有者可以指派任務給自己）。
 */
export function assignableEmployees(department: Department, projectId: string | null, options?: TaskOptions) {
  if (options) {
    const members = options.projects.find((project) => project.id === projectId)?.members ?? []
    return [...new Map([...options.employees, ...members].map((user) => [user.id, user])).values()]
  }
  const own = departmentEmployees(department)
  if (!projectId) return own
  const memberIds = new Set(projectMemberIds(projectId))
  const members = mockUsers.filter((user) => memberIds.has(user.id) && !(user.role === 'employee' && user.department === department))
  return [...own, ...members.filter((user) => user.role !== 'admin'), ...members.filter((user) => user.role === 'admin')]
}

/**
 * 誰能管理一筆任務（編輯、改派、改狀態、刪除、審核）——所有寫入動作和畫面都用這一個函式判斷。
 * 負責人是員工：任務所屬部門的主管。
 * 負責人是主管或管理員（只會是專案任務）：這個專案的擁有者；專案已永久刪除、查不到擁有者時回到部門主管。
 * 不看專案是否封存（封存後誰都不能異動，由 taskLocked 另外判斷）。
 */
export function canManageTask(actorId: number, task: Pick<Task, 'department' | 'assigneeId' | 'projectId' | 'remote'>) {
  if (task.remote) return task.remote.canManage
  const actor = findTaskUser(actorId)
  if (!actor) return false
  const departmentManager = actor.role === 'manager' && actor.department === task.department
  if (findTaskUser(task.assigneeId)?.role === 'employee') return departmentManager
  const ownerId = projectOwnerId(task.projectId)
  return ownerId === null ? departmentManager : ownerId === actor.id
}

/** 部門裡未封存的專案；來源是專案管理（../projects/api.ts），任務派發不自己維護專案清單 */
export function departmentProjects(department: Department) {
  return managedProjects(department).map(({ id, name }) => ({ id, name, department }))
}

/** 專案名稱；專案已封存或不存在時回傳 undefined（清單顯示「—」） */
export function projectName(projectId: string | null) {
  return managedProjectName(projectId) ?? undefined
}

export const ARCHIVED_TASK_NOTICE = '專案已封存，任務只能檢視；復原專案後才能異動。'

/** 任務屬於已封存的專案：只能檢視，復原專案後才能異動。永久刪除的專案不算 */
/** 負責人選項在姓名後面標示的身份：其他部門的人標部門，管理員標「管理員」，同部門的人不標 */
export function assigneeSuffix(user: { role: string; department: Department | null }, department: Department) {
  if (user.role === 'admin') return '（管理員）'
  return user.department && user.department !== department ? `（${departmentLabels[user.department]}）` : ''
}

export function taskLocked(task: Pick<Task, 'kind' | 'projectId' | 'remote'>) {
  if (task.remote) return task.remote.archived
  return task.kind === 'project' && isProjectArchived(task.projectId)
}
