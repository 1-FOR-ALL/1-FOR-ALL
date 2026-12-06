import { departmentLabels, type User } from '../../../types'
import { fullName } from './format'
import type { FileItem } from './types'
import { userWithDepartment } from './users'

/** 「權限不足」：開啟檔案（Permission rules） */
export function openDeniedLines(item: FileItem): string[] {
  return [`您沒有開啟「${fullName(item)}」的權限。`, `如需存取，請聯絡檔案擁有者（${userWithDepartment(item.uploaderId)}）。`]
}

/** 「權限不足」：派發檔案（Dispatch files to colleagues） */
export function dispatchDeniedLines(item: FileItem): string[] {
  return [`您沒有派發「${fullName(item)}」的權限。`, '部門機密檔案僅限部門主管派發。']
}

/** 「陳大文（資訊部）」 */
export function personLabel(user: User): string {
  return user.department ? `${user.name}（${departmentLabels[user.department]}）` : user.name
}

/** 派發成功的說明：「已將 2 個檔案派發給陳大文、李美玲（資訊部）。」；不同部門時每人各自標示部門 */
export function dispatchSummary(count: number, recipients: readonly User[]): string {
  const departments = new Set(recipients.map((user) => user.department))
  const first = recipients[0]?.department
  const names =
    departments.size === 1 && first
      ? `${recipients.map((user) => user.name).join('、')}（${departmentLabels[first]}）`
      : recipients.map(personLabel).join('、')
  return `已將 ${count} 個檔案派發給${names}。`
}
