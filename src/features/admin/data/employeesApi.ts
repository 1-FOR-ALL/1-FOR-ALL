import { authorizedRequest, userOfEmployee, type EmployeeDto } from '../../../auth/authApi'
import { ApiError } from '../../../lib/api/client'
import type { AdminUser, AdminUserStatus } from './types'
import type { UpdateOutcome, UpdateStep, UsersBackend } from './usersStore'

/**
 * 後端模式（設定了 VITE_API_BASE_URL）的人員資料：人員帳號列表改讀 GET /api/employees。
 * 這一版只讀取；新增、編輯、停用、啟用在儲存時擋下，不送出寫入請求（第二步再串接）。
 */

/** GET /api/employees 的一筆員工；後端之後可能改回傳 status（草稿 Q3），目前是 account_status */
export type ApiEmployee = EmployeeDto & { status?: string | null }

/** 帳號狀態：status 優先，沒有時用 account_status；只有 disabled 是停用（locked 是登入失敗的暫時鎖定，帳號仍啟用） */
function statusOf(employee: ApiEmployee): AdminUserStatus {
  const raw = employee.status ?? employee.account_status
  return raw?.trim().toLowerCase() === 'disabled' ? 'disabled' : 'active'
}

/**
 * 後端員工 → 模組的 AdminUser。id、姓名、角色、部門沿用登入用的 userOfEmployee（id 不是正整數時丟出格式錯誤）；
 * 後端 id 不會重複使用，uid 固定為 api-<id>；後端還沒有電話欄位（草稿 Q7），一律空白
 */
export function employeeToAdminUser(employee: ApiEmployee): AdminUser {
  const user = userOfEmployee(employee)
  return {
    id: user.id,
    uid: `api-${user.id}`,
    name: user.name,
    role: user.role,
    department: user.department,
    jobTitle: employee.job_title ?? '',
    email: employee.email ?? '',
    phone: '',
    status: statusOf(employee),
  }
}

/** 後端模式下按儲存、停用、啟用時的原因：檢查通過，但不送出寫入請求 */
export const READ_ONLY_TEXT = '後端尚未開放修改，這次的變更沒有儲存'
/** 列表標題下的說明 */
export const API_NOTE_TEXT = '資料來自後端；這裡的修改還不會存到後端'
/** 已顯示名單後重讀失敗 */
export const API_STALE_TEXT = '無法讀取最新的人員資料，下面的名單不保證是最新的，請稍後按「重試」。'

/** 讀取失敗的說明 */
export const API_UNREACHABLE_TEXT = '無法連線到伺服器，請稍後按「重試」。伺服器剛啟動時可能需要將近一分鐘。'
export const API_FORBIDDEN_TEXT = '你沒有權限讀取人員資料。'
export const API_INVALID_TEXT = '伺服器回應的格式不正確，請稍後按「重試」。'
export const API_LOAD_FAILED_TEXT = '無法讀取人員資料，請稍後按「重試」。'

/** 讀取失敗：message 是可直接顯示的說明 */
class EmployeesLoadError extends Error {}

/*
 * client.ts 的狀態 0 錯誤只有訊息能分辨原因，沒有共用常數（client.ts 是共用檔案，這次不改）：
 * 只有確定是連不上或逾時才說「無法連線」，確定是格式錯誤才說格式不正確；其他狀態 0
 * （例如瀏覽器暫時讀不到登入憑證）一律是一般的讀取失敗，client.ts 的文字改了也不會誤報成「無法連線」
 */
const UNREACHABLE_MESSAGES = ['無法連線到伺服器', '伺服器沒有回應']
const INVALID_FORMAT_MESSAGE = '伺服器回應的格式不正確'

/** 讀取失敗的說明：連不上或逾時、403、格式錯誤、其他。401 由 authorizedRequest 通知共用登入流程登出，這裡只給一般說明 */
function loadFailureText(error: unknown): string {
  if (error instanceof EmployeesLoadError) return error.message
  if (error instanceof ApiError) {
    if (error.status === 403) return API_FORBIDDEN_TEXT
    if (error.status === 0 && UNREACHABLE_MESSAGES.includes(error.message)) return API_UNREACHABLE_TEXT
    if (error.status === 0 && error.message === INVALID_FORMAT_MESSAGE) return API_INVALID_TEXT
  }
  return API_LOAD_FAILED_TEXT
}

async function fetchEmployees(): Promise<AdminUser[]> {
  let data: unknown
  try {
    data = await authorizedRequest<unknown>('/api/employees')
  } catch (error) {
    throw new EmployeesLoadError(loadFailureText(error))
  }
  if (!Array.isArray(data)) throw new EmployeesLoadError(API_INVALID_TEXT)
  try {
    return data.map((item) => employeeToAdminUser(item as ApiEmployee))
  } catch {
    // 任一筆缺欄位或 id 不對：整份視為格式錯誤，不顯示部分名單
    throw new EmployeesLoadError(API_INVALID_TEXT)
  }
}

/**
 * 後端模式的 backend：read 讀 GET /api/employees；transact 以最新名單執行 step，
 * 只讀取的 step（write: false，例如 seedStep）照常回傳，其他通過檢查的 step 不寫入、回傳 READ_ONLY_TEXT。
 * 欄位錯誤、權限、目標已不存在照常回傳，表單與列表沿用既有的顯示方式。沒有跨分頁通知（回到分頁時版面會重讀）
 */
export function employeesApiBackend(): UsersBackend {
  return {
    persistent: true,
    readOnly: true,
    read: fetchEmployees,
    transact: async <T>(step: UpdateStep<T>): Promise<UpdateOutcome<T>> => {
      let latest: AdminUser[]
      try {
        latest = await fetchEmployees()
      } catch (error) {
        return { ok: false, kind: 'saveFailed', reason: loadFailureText(error) }
      }
      const result = step(latest, { empty: false })
      if (!result.ok) return { ...result, latest }
      if (result.write === false) return { ok: true, value: result.value, latest }
      return { ok: false, kind: 'blocked', reason: READ_ONLY_TEXT, latest }
    },
    subscribe: () => () => {},
    close: () => {},
  }
}
