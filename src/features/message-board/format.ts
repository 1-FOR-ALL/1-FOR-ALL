import { mockUsers } from '../../mocks/users'
import { departmentLabels } from '../../types'
import type { BoardScope } from './types'

const pad = (value: number) => String(value).padStart(2, '0')

/** 顯示用日期時間：2026/11/19 14:28（使用者電腦的當地時間） */
export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 所有 mock 使用者的姓名，用來辨認文字裡的「@姓名」 */
export const userNames: string[] = mockUsers.map((user) => user.name)

/** 使用者姓名；找不到 mock 使用者時顯示「未知使用者」 */
export function userName(userId: number): string {
  return mockUsers.find((user) => user.id === userId)?.name ?? '未知使用者'
}

/** 留言板名稱：公司留言板或部門名稱 */
export function scopeLabel(scope: BoardScope): string {
  return scope === 'company' ? '公司留言板' : departmentLabels[scope]
}

/** 留言所屬列表的網址 */
export function boardPath(scope: BoardScope): string {
  return scope === 'company' ? '/message-board' : '/message-board/dept'
}
