/** 由示範使用者名單取得行程涉及的部門。 */
import { mockUsers } from '../../../mocks/users'
import { departmentLabels } from '../../../types'

// 依實際選中的參與者去除重複部門，無部門資料時沿用原行程的部門。
export function getCalendarDepartments(participants: string[] = [], fallback?: string) {
  const departments = new Set<string>()
  for (const user of mockUsers) {
    if (user.department && participants.includes(user.name)) {
      departments.add(departmentLabels[user.department])
    }
  }
  if (departments.size === 0 && fallback) departments.add(fallback)
  return [...departments]
}
