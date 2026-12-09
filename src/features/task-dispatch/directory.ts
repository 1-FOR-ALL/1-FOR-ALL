import { mockUsers } from '../../mocks/users.ts'
import type { Department } from '../../types.ts'
import { departmentProjects as managedProjects, projectName as managedProjectName } from '../projects/api.ts'

export function findTaskUser(id: number | null) {
  return mockUsers.find((user) => user.id === id)
}

export function departmentEmployees(department: Department) {
  return mockUsers.filter((user) => user.role === 'employee' && user.department === department)
}

/** 部門裡未封存的專案；來源是專案管理（../projects/api.ts），任務派發不自己維護專案清單 */
export function departmentProjects(department: Department) {
  return managedProjects(department).map(({ id, name }) => ({ id, name, department }))
}

/** 專案名稱；專案已封存或不存在時回傳 undefined（清單顯示「—」） */
export function projectName(projectId: string | null) {
  return managedProjectName(projectId) ?? undefined
}
