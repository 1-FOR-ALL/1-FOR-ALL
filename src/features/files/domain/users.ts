import { mockUsers } from '../../../mocks/users'
import { departmentLabels, type User } from '../../../types'

export function findUser(id: number): User | undefined {
  return mockUsers.find((user) => user.id === id)
}

export function userName(id: number): string {
  return findUser(id)?.name ?? '未知使用者'
}

/** 「業務部 陳志豪」；沒有部門時只有姓名 */
export function userWithDepartment(id: number): string {
  const user = findUser(id)
  if (!user) return '未知使用者'
  return user.department ? `${departmentLabels[user.department]} ${user.name}` : user.name
}
