import { createContext, useContext } from 'react'
import type { Role } from '../../types'
import type { DepartmentFilter, RoleFilter } from './data/filter'
import type { DraftErrors } from './data/rules'
import type { AdminUser, AdminUserStatus, UserDraft } from './data/types'
import type { ResetPasswordResult } from './data/usersStore'
import type { ToastKind } from './useToast'
import type { AdminTabEntry, AdminTabId } from './tabs/openTabs'

/** 儲存結果：欄位錯誤顯示在欄位下方；reason 是不屬於任何欄位的原因（目標已不存在、沒有權限、寫入失敗），顯示在表單上 */
export type SaveResult = { ok: true; user: AdminUser } | { ok: false; errors: DraftErrors; reason?: string }

export type StatusResult = { ok: true } | { ok: false; reason: string }

/** 同一位人員已有停用或啟用還沒完成時的原因 */
export const STATUS_BUSY_TEXT = '這位人員的帳號狀態正在更新，請等完成後再操作'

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
  /** 資料會存進瀏覽器；false 代表瀏覽器從一開始就封鎖儲存，修改只保留在這個分頁的記憶體 */
  persistent: boolean
  /** 資料來自後端（設定了後端網址）：寫入送到後端；新增表單多員工編號與初始密碼，編輯時 Email 唯讀 */
  apiMode: boolean
  /**
   * 以下寫入都經過 data/usersStore 的跨分頁鎖：在鎖裡讀取儲存的最新資料（其他分頁可能剛改過）、檢查規則與目標，
   * 通過才寫入。寫入成功後才更新畫面；沒通過或寫入失敗時不改資料，並把畫面更新成儲存裡的最新資料。
   * uid 是開始操作時看到的人員 uid：存檔被重設後同一個 id 已是另一位人員，這時回傳原因、不寫入。
   */
  /** 新增人員，回傳新的人員、欄位錯誤或原因；secret 是後端模式的初始密碼（只送出，不保存） */
  addUser: (draft: UserDraft, secret?: { password: string }) => Promise<SaveResult>
  /**
   * 更新人員欄位（狀態不變）：只套用 draft 與 original（開始編輯時的資料）不同的欄位，其他欄位保留最新值
   */
  updateUser: (id: number, uid: string | undefined, draft: UserDraft, original: UserDraft) => Promise<SaveResult>
  /** 重設別人的密碼；只有後端模式有，示範模式為 undefined（對話框顯示尚未開放） */
  resetPassword?: (target: { id: number; uid: string }, password: string) => Promise<ResetPasswordResult>
  /**
   * 停用或啟用；同一位人員已有停用或啟用還沒完成、違反主管規則、沒有權限、目標已不存在或寫入失敗時回傳原因（可直接顯示）
   */
  setUserStatus: (id: number, uid: string, status: AdminUserStatus) => Promise<StatusResult>
  /**
   * 停用或啟用還沒完成（含寫入後的重讀）的人員 uid。同一位人員同時只送一筆，進行中再呼叫 setUserStatus 會直接回傳原因、不送出；
   * 列表依這份紀錄暫停這位人員的啟用與停用按鈕
   */
  statusPending: ReadonlySet<string>

  list: ListState
  setList: (patch: Partial<ListState>) => void
  /** 最後顯示的人員列表網址（含 ?status=），回列表時使用 */
  listPath: string

  /** 完成提示列（2 秒）；kind 為 blocked 時顯示「無法完成」 */
  showToast: (message: string, kind?: ToastKind) => void

  getTab: (id: AdminTabId) => AdminTabEntry | undefined
  /** 保存表單草稿；dirty 為 false 時清掉草稿。base 為開始修改時的人員資料（頁籤記住的人員 uid 不變） */
  saveDraft: (id: AdminTabId, draft: UserDraft, dirty: boolean, base?: UserDraft) => void
  /** 關閉頁籤：有未儲存修改時先確認；關閉的是目前頁籤時回到人員列表 */
  requestCloseTab: (id: AdminTabId) => void
  /** 立即關閉頁籤，不切換頁面 */
  closeTabNow: (id: AdminTabId) => void
  /**
   * 送出新增／編輯表單：run 執行 addUser 或 updateUser。儲存中的狀態、欄位錯誤與原因記在 tabs/tabSaves（表單用 useTabSave 讀取），
   * 同一個頁籤儲存中不重複送出。成功時關閉頁籤並提示，使用者還在那張表單上才回到列表；已離開後臺時只從 sessionStorage 關掉頁籤
   */
  submitTab: (id: AdminTabId, run: () => Promise<SaveResult>) => void
}

export const AdminContext = createContext<AdminContextValue | null>(null)

export function useAdmin(): AdminContextValue {
  const value = useContext(AdminContext)
  if (!value) throw new Error('useAdmin 必須在 AdminLayout 裡使用')
  return value
}
