import { mockUsers } from '../../mocks/users.ts'
import type { Department } from '../../types.ts'
import {
  departmentProjects as managedProjects,
  isProjectArchived,
  projectMemberIds,
  projectName as managedProjectName,
} from '../projects/api.ts'

export function findTaskUser(id: number | null) {
  return mockUsers.find((user) => user.id === id)
}

export function departmentEmployees(department: Department) {
  return mockUsers.filter((user) => user.role === 'employee' && user.department === department)
}

/**
 * 可以當任務負責人的員工：部門的員工；專案任務再加上該專案裡其他部門的員工成員（排在部門員工後面）。
 * 主管和管理員不能當負責人（他們在任務派發沒有「我的任務」）。
 */
export function assignableEmployees(department: Department, projectId: string | null) {
  const own = departmentEmployees(department)
  if (!projectId) return own
  const memberIds = new Set(projectMemberIds(projectId))
  const guests = mockUsers.filter((user) => user.role === 'employee' && user.department !== department && memberIds.has(user.id))
  return [...own, ...guests]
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
export function taskLocked(task: { kind: string; projectId: string | null }) {
  return task.kind === 'project' && isProjectArchived(task.projectId)
}
