import type { User } from '../../../types'
import { descendantsOf } from './listing'
import { fullName } from './format'
import { NOT_ALLOWED } from '../store/apiErrors'
import { peekApiFileStore } from '../store/fileStore'
import { PROJECT_ACCESS_UNKNOWN, PROJECT_ARCHIVED } from './messages'
import { areaArchived, canUseProjectArea, isProjectMember } from './projects'
import type { FileArea, FileItem } from './types'

/**
 * 檔案管理的操作：
 * open = 預覽、下載、列印、複製；upload = 上傳檔案與新增文件；createFolder = 新增資料夾。
 */
export type FileAction = 'open' | 'upload' | 'createFolder' | 'rename' | 'delete' | 'edit' | 'dispatch'

export type PermissionResult = { allowed: true } | { allowed: false; reason: string }

/** 不是專案成員（或專案已不存在）時，專案檔案區的所有操作都用這個原因拒絕 */
export const NOT_PROJECT_MEMBER = '只有專案成員可以使用這個專案的檔案'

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
    // 以專案目前的成員為準：被移出專案的人，連自己上傳過的檔案也不能再開啟或變更
    if (!canUseProjectArea(user, area)) return deny(NOT_PROJECT_MEMBER)
    return withBackend(user, action, area, item, projectRule(action, isUploader))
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

function projectRule(action: FileAction, isUploader: boolean): PermissionResult {
  switch (action) {
    case 'rename':
    case 'delete':
    case 'edit':
      return isUploader ? ALLOWED : deny('只有上傳者本人可以變更此檔案')
    default:
      return ALLOWED
  }
}

/**
 * 後端對這個操作的判斷：專案區的項目旗標（can_open、can_edit、can_dispatch）與檔案區旗標（can_upload、can_create_folder）。
 * 示範模式、還沒讀到、或項目不是來自後端時為 undefined，交給現有規則
 */
function backendAllows(action: FileAction, area: FileArea, item?: FileItem): boolean | undefined {
  const api = peekApiFileStore()
  if (!api) return undefined
  switch (action) {
    case 'upload':
      return api.areaAccess(area)?.upload
    case 'createFolder':
      return api.areaAccess(area)?.createFolder
    case 'open':
      return item?.access?.open
    case 'rename':
    case 'delete':
    case 'edit':
      return item?.access?.edit
    case 'dispatch':
      return item?.access?.dispatch
  }
}

/**
 * 後端模式的專案區（Project area permissions from the backend）：現有規則與後端都允許才允許。
 * 後端規則：管理員不是成員時只能看清單、進入資料夾；封存的專案只能檢視。
 * 停用原因依序：不是成員的管理員、現有規則的原因、專案已封存、其他。
 */
function withBackend(
  user: User,
  action: FileAction,
  area: FileArea & { type: 'project' },
  item: FileItem | undefined,
  local: PermissionResult,
) {
  const backend = backendAllows(action, area, item)
  if (backend === undefined) {
    // 檔案區的操作（上傳、新增文件、新增資料夾）：後端模式下權限還沒讀到或第一次讀取失敗時先不允許，
    // 不退回現有規則（否則不是成員的管理員會被當成允許）。示範模式沒有 API store，照現有規則
    if (item === undefined && (action === 'upload' || action === 'createFolder') && peekApiFileStore()) {
      return local.allowed ? deny(PROJECT_ACCESS_UNKNOWN) : local
    }
    return local
  }
  if (local.allowed && backend) return ALLOWED
  if (user.role === 'admin' && !isProjectMember(user, area.projectId)) return deny(NOT_PROJECT_MEMBER)
  if (!local.allowed) return local
  return deny(areaArchived(area) ? PROJECT_ARCHIVED : NOT_ALLOWED)
}

export function allowed(user: User, action: FileAction, area: FileArea, item?: FileItem): boolean {
  return can(user, action, area, item).allowed
}

/**
 * 刪除資料夾會連同裡面所有項目一起刪除：除了資料夾本身，裡面每個項目也都要能刪，
 * 否則停用並說明（避免繞過專案區「只有上傳者本人可以刪除」等規則）。
 */
export function canDeleteFolder(user: User, items: readonly FileItem[], folder: FileItem): PermissionResult {
  const own = can(user, 'delete', folder.area, folder)
  if (!own.allowed) return own
  const blocked = descendantsOf(items, folder.id).find((item) => !can(user, 'delete', item.area, item).allowed)
  return blocked ? deny('資料夾內有您無法刪除的項目（例如「' + fullName(blocked) + '」），無法刪除整個資料夾') : ALLOWED
}

/** 不允許時的原因；允許時為 null（選單停用原因用） */
export function denialReason(result: PermissionResult): string | null {
  return result.allowed ? null : result.reason
}
