import { createContext, useContext } from 'react'
import type { DepartmentFilter, RoleFilter } from './data/filter'
import type { AdminUser, AdminUserStatus, UserDraft } from './data/types'
import type { ToastKind } from './useToast'
import type { AdminTabEntry, AdminTabId } from './tabs/openTabs'

/** 人員列表的篩選狀態：放在版面裡，切換頁籤、從表單回來都保留（啟用狀態寫在網址 query） */
export interface ListState {
  role: RoleFilter
  department: DepartmentFilter
  query: string
  page: number
}

export interface AdminContextValue {
  users: AdminUser[]
  /** 目前登入者的 id（不能停用自己、不能改自己的角色） */
  currentUserId: number
  /** 新增人員（需先通過 validateUserDraft），回傳新的人員 */
  addUser: (draft: UserDraft) => AdminUser
  /** 更新人員欄位（狀態不變）；找不到時回傳 undefined */
  updateUser: (id: number, draft: UserDraft) => AdminUser | undefined
  setUserStatus: (id: number, status: AdminUserStatus) => void

  list: ListState
  setList: (patch: Partial<ListState>) => void
  /** 最後顯示的人員列表網址（含 ?status=），回列表時使用 */
  listPath: string

  /** 完成提示列（2 秒）；kind 為 blocked 時顯示「無法完成」 */
  showToast: (message: string, kind?: ToastKind) => void

  getTab: (id: AdminTabId) => AdminTabEntry | undefined
  saveDraft: (id: AdminTabId, draft: UserDraft, dirty: boolean) => void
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
