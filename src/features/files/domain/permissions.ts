import type { User } from '../../../types'
import type { FileArea, FileItem } from './types'

/**
 * 檔案管理的操作：
 * open = 預覽、下載、列印、複製；upload = 上傳檔案與新增文件；createFolder = 新增資料夾。
 */
export type FileAction = 'open' | 'upload' | 'createFolder' | 'rename' | 'delete' | 'edit' | 'dispatch'

export type PermissionResult = { allowed: true } | { allowed: false; reason: string }

const ALLOWED: PermissionResult = { allowed: true }
const deny = (reason: string): PermissionResult => ({ allowed: false, reason })

/**
 * 判斷使用者能否在某個檔案區對某個項目執行操作（Permission rules）。
 * item 省略時代表對檔案區本身的操作（upload、createFolder）。
 */
export function can(user: User, action: FileAction, area: FileArea, item?: FileItem): PermissionResult {
  if (area.type === 'personal') {
    return area.ownerId === user.id ? ALLOWED : deny('只有本人可以使用個人檔案區')
  }

  const isUploader = item !== undefined && item.uploaderId === user.id

  if (area.type === 'project') {
    switch (action) {
      case 'rename':
      case 'delete':
      case 'edit':
        return isUploader ? ALLOWED : deny('只有上傳者本人可以變更此檔案')
      default:
        return ALLOWED
    }
  }

  // 管理員在每個部門區都視同該部門主管
  const isAdmin = user.role === 'admin'
  const isMember = isAdmin || user.department === area.department
  if (!isMember) return deny('只有部門成員可以使用部門檔案區')
  const isManager = isAdmin || user.role === 'manager'
  const confidential = item?.confidential === true

  switch (action) {
    case 'open':
      return !confidential || isUploader || isManager ? ALLOWED : deny('部門機密檔案僅限上傳者與部門主管開啟')
    case 'dispatch':
      return !confidential || isManager ? ALLOWED : deny('部門機密檔案僅限部門主管派發')
    case 'rename':
    case 'delete':
    case 'edit':
      return isManager || isUploader ? ALLOWED : deny('僅主管與上傳者本人可變更此檔案')
    case 'createFolder':
      return isManager ? ALLOWED : deny('僅負責人／主管可新增')
    case 'upload':
      return ALLOWED
  }
}

export function allowed(user: User, action: FileAction, area: FileArea, item?: FileItem): boolean {
  return can(user, action, area, item).allowed
}
