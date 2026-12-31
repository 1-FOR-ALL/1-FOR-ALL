import { departmentLabels, type User } from '../../../types'
import { directoryUsers } from '../store/directory'
import { getApiFileStore } from '../store/fileStore'

/** 人員：示範模式是 mock 的使用者，後端模式是通訊錄（GET /api/directory） */
export function findUser(id: number): User | undefined {
  return directoryUsers().find((user) => user.id === id)
}

/** 姓名：後端模式先用檔案清單回傳的上傳者姓名（離職的人也查得到），再查通訊錄 */
export function userName(id: number): string {
  return getApiFileStore()?.uploaderName(id) ?? findUser(id)?.name ?? '未知使用者'
}

/** 「業務部 陳志豪」；沒有部門時只有姓名 */
export function userWithDepartment(id: number): string {
  const user = findUser(id)
  if (!user) return getApiFileStore()?.uploaderName(id) ?? '未知使用者'
  return user.department ? `${departmentLabels[user.department]} ${user.name}` : user.name
}
