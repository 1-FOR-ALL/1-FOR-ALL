import { mockUsers } from '../../mocks/users.ts'
import { departmentLabels, type Department, type User } from '../../types.ts'

export function findUser(id: number | null): User | undefined {
  return mockUsers.find((user) => user.id === id)
}

export function userName(id: number | null): string {
  return findUser(id)?.name ?? '未知使用者'
}

/** 使用者的部門名稱；管理員沒有部門，顯示「管理員」 */
export function userDepartmentLabel(user: User): string {
  return user.department ? departmentLabels[user.department] : '管理員'
}

export const departmentOptions = (Object.keys(departmentLabels) as Department[]).map((value) => ({ value, label: departmentLabels[value] }))
