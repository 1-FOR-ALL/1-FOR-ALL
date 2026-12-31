import type { User } from '../../../types'
import { can, type PermissionResult } from './permissions'
import type { FileArea, FileItem } from './types'

export type MenuAction = 'edit' | 'preview' | 'download' | 'downloadWord' | 'downloadPdf' | 'rename' | 'copy' | 'print' | 'delete'

export interface MenuEntry {
  action: MenuAction
  label: string
  /** 停用原因；null 表示可用 */
  disabledReason: string | null
  /** 刪除：warning 色、垃圾桶圖示，上方有分隔線 */
  danger?: boolean
  submenu?: MenuEntry[]
}

const reasonOf = (result: PermissionResult): string | null => (result.allowed ? null : result.reason)

/** 兩個條件都要符合；回傳第一個停用原因 */
const both = (a: PermissionResult, b: PermissionResult): string | null => reasonOf(a) ?? reasonOf(b)

/**
 * 「⋯」選單項目（Row action menu）：
 * 檔案依序為 編輯（僅 DOCS）、預覽、下載、重新命名、複製、列印、刪除檔案；
 * 資料夾只有 重新命名、刪除資料夾。沒有權限的項目帶停用原因。
 * availability 讓呼叫端再加上與權限無關的停用原因（例如示範資料沒有實際檔案）。
 */
export function menuEntries(
  user: User,
  area: FileArea,
  item: FileItem,
  availability: (action: MenuAction) => string | null = () => null,
): MenuEntry[] {
  const open = can(user, 'open', area, item)
  const rename = reasonOf(can(user, 'rename', area, item))
  const remove = reasonOf(can(user, 'delete', area, item))

  if (item.kind === 'folder') {
    return [
      { action: 'rename', label: '重新命名', disabledReason: rename },
      { action: 'delete', label: '刪除資料夾', disabledReason: remove ?? availability('delete'), danger: true },
    ]
  }

  const withAvailability = (action: MenuAction, reason: string | null): MenuEntry['disabledReason'] => reason ?? availability(action)

  const entries: MenuEntry[] = []
  if (item.kind === 'doc') entries.push({ action: 'edit', label: '編輯', disabledReason: reasonOf(can(user, 'edit', area, item)) })
  entries.push({ action: 'preview', label: '預覽', disabledReason: reasonOf(open) })
  if (item.kind === 'doc') {
    entries.push({
      action: 'download',
      label: '下載',
      disabledReason: reasonOf(open),
      submenu: [
        { action: 'downloadWord', label: 'Word (.docx)', disabledReason: withAvailability('downloadWord', reasonOf(open)) },
        { action: 'downloadPdf', label: 'PDF', disabledReason: withAvailability('downloadPdf', reasonOf(open)) },
      ],
    })
  } else {
    entries.push({ action: 'download', label: '下載', disabledReason: withAvailability('download', reasonOf(open)) })
  }
  entries.push(
    { action: 'rename', label: '重新命名', disabledReason: rename },
    { action: 'copy', label: '複製', disabledReason: both(open, can(user, 'upload', area)) ?? availability('copy') },
    { action: 'print', label: '列印', disabledReason: withAvailability('print', reasonOf(open)) },
    { action: 'delete', label: '刪除檔案', disabledReason: remove, danger: true },
  )
  return entries
}
