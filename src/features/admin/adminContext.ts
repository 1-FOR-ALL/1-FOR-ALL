import { createContext, useContext } from 'react'
import type { Role } from '../../types'
import type { DepartmentFilter, RoleFilter } from './data/filter'
import type { DraftErrors } from './data/rules'
import type { AdminUser, AdminUserStatus, UserDraft } from './data/types'
import type { ToastKind } from './useToast'
import type { AdminTabEntry, AdminTabId } from './tabs/openTabs'

export type SaveResult = { ok: true; user: AdminUser } | { ok: false; errors: DraftErrors }

/** 人員列表的篩選狀態：放在版面裡，切換頁籤、從表單回來都保留（啟用狀態寫在網址 query） */
export interface ListState {
  role: RoleFilter
  department: DepartmentFilter
  query: string
  page: number
}

export interface AdminContextValue {
  users: AdminUser[]
  /** 目前登入者的 id（不能停用自己、不能改自己的角色與部門） */
  currentUserId: number
  /** 目前登入者的角色：管理員或人資部主管；人資部主管不能變更管理員帳號、不能指定管理員角色 */
  currentUserRole: Role
  /**
   * 以下寫入都以儲存裡的最新資料（其他分頁可能剛改過）重新檢查規則後才寫入；
   * 沒通過時不寫入，並把畫面更新成最新資料。
   */
  /** 新增人員，回傳新的人員或欄位錯誤 */
  addUser: (draft: UserDraft) => SaveResult
  /**
   * 更新人員欄位（狀態不變）：只套用 draft 與 original（開始編輯時的資料）不同的欄位，
   * 其他欄位保留最新值；找不到人員時 errors 為空物件
   */
  updateUser: (id: number, draft: UserDraft, original: UserDraft) => SaveResult
  /** 停用或啟用；啟用違反主管規則（例如「業務部已有主管王小明」）或沒有權限變更這位人員時回傳原因 */
  setUserStatus: (id: number, status: AdminUserStatus) => { ok: true } | { ok: false; reason: string }

  list: ListState
  setList: (patch: Partial<ListState>) => void
  /** 最後顯示的人員列表網址（含 ?status=），回列表時使用 */
  listPath: string

  /** 完成提示列（2 秒）；kind 為 blocked 時顯示「無法完成」 */
  showToast: (message: string, kind?: ToastKind) => void

  getTab: (id: AdminTabId) => AdminTabEntry | undefined
  /** 保存表單草稿；dirty 為 false 時清掉草稿。base 為開始修改時的人員資料 */
  saveDraft: (id: AdminTabId, draft: UserDraft, dirty: boolean, base?: UserDraft) => void
  /** 關閉頁籤：有未儲存修改時先確認；關閉的是目前頁籤時回到人員列表 */
  requestCloseTab: (id: AdminTabId) => void
  /** 立即關閉頁籤（儲存成功後使用），不切換頁面 */
  closeTabNow: (id: AdminTabId) => void
}

export const AdminContext = createContext<AdminContextValue | null>(null)

export function useAdmin(): AdminContextValue {
  const value = useContext(AdminContext)
  if (!value) throw new Error('useAdmin 必須在 AdminLayout 裡使用')
  return value
}
