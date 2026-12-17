import { mockUsers } from '../../mocks/users'

const pad = (value: number) => String(value).padStart(2, '0')

/** 顯示用日期時間：2026/12/01 09:00（使用者電腦的當地時間） */
export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** datetime-local 欄位用的值：2026-12-01T09:00 */
export function toLocalInputValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 建立者姓名；找不到 mock 使用者時顯示「未知使用者」 */
export function creatorName(userId: number): string {
  return mockUsers.find((user) => user.id === userId)?.name ?? '未知使用者'
}
