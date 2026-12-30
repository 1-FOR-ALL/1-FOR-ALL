import { departmentLabels, roleLabels, type User } from '../../types'
import { knownPeople } from './store/directory'
import { nameOf } from './store/personNames'

/** 依 id 取得人員：示範模式是 mock 使用者，後端模式是通訊錄（見 store/directory.ts） */
export function findUser(id: number): User | undefined {
  return knownPeople().find((user) => user.id === id)
}

/** 姓名：先用申請回應裡的姓名（停用帳號不在通訊錄也查得到），再查通訊錄或 mock 使用者 */
export function userName(id: number): string {
  return nameOf(id) ?? findUser(id)?.name ?? '未知使用者'
}

/** 姓名（部門）；管理員沒有部門時顯示角色 */
export function userWithDepartment(id: number): string {
  const user = findUser(id)
  if (!user) return userName(id)
  const unit = user.department ? departmentLabels[user.department] : roleLabels[user.role]
  return `${user.name}（${unit}）`
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** MM/DD */
export function formatShortDate(iso: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  return `${pad(date.getMonth() + 1)}/${pad(date.getDate())}`
}

/** MM/DD HH:mm */
export function formatShortDateTime(iso: string): string {
  const date = new Date(iso)
  return `${formatShortDate(iso)} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** YYYY/MM/DD HH:mm */
export function formatDateTime(iso: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  return `${date.getFullYear()}/${formatShortDateTime(iso)}`
}
