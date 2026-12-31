import {
  ApiError,
  apiEventStream,
  apiRequest,
  apiRequestEnvelope,
  type ApiEventStreamOptions,
  type ApiRequestOptions,
} from '../lib/api/client'
import type { Department, Role, User } from '../types'
import { readApiSessionState, requestApiSessionCheck } from './apiSession'

/** 後端回傳的員工資料（GET /api/auth/me、/api/employees）；bigint 的 id 以字串回傳 */
export interface EmployeeDto {
  id: string
  employee_no: string
  name: string
  job_title: string | null
  department_id: string | null
  /** 部門代碼，例如 hr；沒有部門時為 null */
  department: string | null
  job_grade_id: string
  /** 職等代碼：admin、manager，其他一律視為一般員工 */
  job_grade: string
  email: string | null
  account_status: string | null
  created_at: string
}

/** POST /api/auth/login 成功時的 data */
export interface LoginData {
  access_token: string
  token_type: string
  /** token 有效秒數 */
  expires_in: number
  employee_id: string
  /** true 時要先改密碼：改之前只能呼叫 GET /api/auth/me 與 PUT /api/auth/password */
  must_change_password: boolean
}

const DEPARTMENTS: readonly Department[] = ['hr', 'finance', 'sales', 'marketing', 'it']

/**
 * 後端員工 → 前端共用的 User。id 直接用後端的員工 id；
 * 職等不是 admin、manager 時視為一般員工，部門代碼不是前端認得的五個部門時視為沒有部門。
 */
export function userOfEmployee(employee: EmployeeDto): User {
  const id = Number(employee.id)
  if (!Number.isSafeInteger(id) || id <= 0) throw new ApiError(0, '伺服器回應的格式不正確')
  const grade = employee.job_grade.trim().toLowerCase()
  const role: Role = grade === 'admin' ? 'admin' : grade === 'manager' ? 'manager' : 'employee'
  const department = employee.department?.trim().toLowerCase() as Department | undefined
  return {
    id,
    name: employee.name,
    role,
    department: role !== 'admin' && department && DEPARTMENTS.includes(department) ? department : null,
  }
}

/** 登入；帳號或密碼錯誤 401、帳號暫時鎖定 423（ACCOUNT_LOCKED）、帳號停用 403、同一來源嘗試太多次 429 */
export function login(email: string, password: string): Promise<LoginData> {
  return apiRequest<LoginData>('/api/auth/login', { method: 'POST', body: { email, password } })
}

/** token 的到期時間（毫秒） */
export function expiresAtOf(data: LoginData, now: number = Date.now()): number {
  return now + data.expires_in * 1000
}

/** 以 token 取得登入者 */
export async function fetchCurrentUser(token: string, signal?: AbortSignal): Promise<User> {
  return userOfEmployee(await apiRequest<EmployeeDto>('/api/auth/me', { token, signal }))
}

/** 修改自己的密碼（首次登入的強制改密碼也用這支）；目前密碼不正確時 400 */
export function changeOwnPassword(token: string, currentPassword: string, newPassword: string): Promise<void> {
  return apiRequest<void>('/api/auth/password', {
    method: 'PUT',
    token,
    body: { current_password: currentPassword, new_password: newPassword },
  })
}

const rejectedListeners = new Set<(token: string) => void>()
const reject = (token: string) => {
  for (const listener of [...rejectedListeners]) listener(token)
}

/**
 * 後端不再接受目前的登入憑證（401）時通知，帶上被拒絕的那一份 token；AuthProvider 用來登出。回傳取消訂閱的函式。
 * token 不一定是 AuthProvider 記下的那一份：同一位在其他分頁換發的新憑證可以直接使用，被拒絕的可能是新的那一份
 */
export function onSessionRejected(listener: (token: string) => void): () => void {
  rejectedListeners.add(listener)
  return () => void rejectedListeners.delete(listener)
}

/** 被後端拒絕、但當時讀不到存檔而無法確認是不是目前憑證的 token；讀得到後由 settlePendingRejection 核對 */
let pendingRejectedToken: string | null = null
const pendingListeners = new Set<() => void>()

/** 有待核對的 401 時通知；AuthProvider 用來排定補讀。回傳取消訂閱的函式 */
export function onRejectionPending(listener: () => void): () => void {
  pendingListeners.add(listener)
  return () => void pendingListeners.delete(listener)
}

/**
 * 後端拒絕了某個 token（401）：
 * - 確實讀到的目前憑證就是它 → 通知登出
 * - 這次讀不到存檔（手上是先前讀到的那一份，存檔裡可能已是其他分頁的新憑證）→ 先記下來，讀得到後再核對，不馬上登出
 * - 目前的憑證已經是別的 → 被拒絕的是舊憑證，不處理
 */
export function reportRejectedToken(token: string) {
  const state = readApiSessionState()
  if (state.status === 'ok' && state.verified) {
    if (state.session.token === token) reject(token)
    return
  }
  if (state.status === 'unreadable' || (state.status === 'ok' && state.session.token === token)) {
    pendingRejectedToken = token
    for (const listener of [...pendingListeners]) listener()
  }
}

/**
 * 核對先前記下的 401：仍讀不到存檔時回傳 pending（稍後再試）；讀得到後，存檔裡仍是被拒絕的那一份才通知登出，
 * 已換成別的憑證（或已沒有憑證）就作廢。沒有待核對的回傳 none。
 */
export function settlePendingRejection(): 'none' | 'pending' | 'settled' {
  if (pendingRejectedToken === null) return 'none'
  const state = readApiSessionState()
  if (state.status === 'unreadable' || (state.status === 'ok' && !state.verified)) return 'pending'
  const token = pendingRejectedToken
  pendingRejectedToken = null
  if (state.status === 'ok' && state.session.token === token) reject(token)
  return 'settled'
}

/** 測試用：清掉待核對的 401，模擬重新整理 */
export function forgetPendingRejection() {
  pendingRejectedToken = null
}

/**
 * 這個分頁目前的登入者（null 表示未登入），由 AuthProvider 在登入、登出、分頁同步時更新。
 * checking 表示載入時讀不到登入憑證、AuthProvider 還在補讀，還不知道這個分頁有沒有登入；
 * 或頁面還原後還沒對過登出標記，還不知道還原前的登入者算不算數：這期間不送出請求。
 * undefined 表示沒有 AuthProvider（例如單獨測試這個模組），這時不核對
 */
let pageUserId: number | null | 'checking' | undefined

/** AuthProvider 用：告訴 authorizedRequest 這個分頁現在登入的是誰 */
export function setRequestIdentity(userId: number | null | 'checking' | undefined) {
  pageUserId = userId
}

/**
 * 需要登入的 API 都用這個：自動帶上目前登入者的 token。
 * 送出前核對憑證屬於這個分頁的登入者，對不上就不送出、丟出 401：
 * - 這個分頁未登入（登出後共用存檔裡可能還留著另一位的、或清不掉的憑證）
 * - 憑證是另一位的（其他分頁換人登入，同步的事件還沒到）：另外請 AuthProvider 的同步流程處理
 * 同一位換發的新憑證照常使用。
 * 後端回 401（token 過期、帳號被停用或鎖定）時通知登出（登入逾時），並丟出 401 的 ApiError。
 * 登入憑證已到期或已被清掉（其他分頁登出）時一樣丟出 401，登入狀態交給 AuthProvider 的同步流程判定：
 * 到期當成登入逾時（有分頁同步在等補讀時先等結果），被清掉則同步成一般登出。
 * 暫時讀不到登入憑證（瀏覽器拒絕讀取）、或載入時讀不到而 AuthProvider 還沒確認登入者時不登出，丟出狀態 0 的 ApiError，呼叫端可以稍後再試；
 * 用先前讀到的憑證送出而被拒絕（401）時先記下來，讀得到存檔後確認仍是同一份才登出（見 reportRejectedToken）。
 */
export function authorizedRequest<T>(path: string, options: Omit<ApiRequestOptions, 'token'> = {}): Promise<T> {
  return sendAuthorized(path, options, apiRequest<T>)
}

/**
 * 和 authorizedRequest 相同，但回傳整個回應（data 以外的欄位也保留），
 * 給分頁列表這類把資訊放在 data 旁邊的 API 使用，例如 { message, data, pagination }。
 */
export function authorizedEnvelope(path: string, options: Omit<ApiRequestOptions, 'token'> = {}): Promise<Record<string, unknown>> {
  return sendAuthorized(path, options, apiRequestEnvelope)
}

/**
 * 帶登入憑證開啟事件串流（Server-Sent Events），讀取規則見 apiEventStream。
 * 送出前的登入檢查、後端回 401 時的處理都和 authorizedRequest 相同。
 * 登入狀態只在開啟連線前檢查一次：連線開著之後，登出、換人登入、憑證更新或到期都不會讓它自己關閉，
 * 這條連線會繼續用開啟時的憑證收事件。呼叫端必須在這些時候（以及元件卸載時）用 signal 取消，
 * 需要的話再用新的登入者重新開啟，並確保舊連線晚到的事件不會更新新登入者的畫面。
 */
export function authorizedEventStream(path: string, options: Omit<ApiEventStreamOptions, 'token'>): Promise<void> {
  return sendAuthorized(path, options, apiEventStream)
}

async function sendAuthorized<T, O extends { token?: string }>(
  path: string,
  options: Omit<O, 'token'>,
  send: (path: string, options: O) => Promise<T>,
): Promise<T> {
  // 這個分頁未登入：不論讀不讀得到存檔都是 401，登入狀態沒有要同步的，直接拒絕
  if (pageUserId === null) throw new ApiError(401, '尚未登入，請重新登入')
  // 還不知道這個分頁有沒有登入（載入時讀不到登入憑證，還在補讀；或頁面還原後還沒對過登出標記）：
  // 即使這時剛好讀得到存檔，也等 AuthProvider 確認登入者後再送出
  if (pageUserId === 'checking') throw new ApiError(0, '暫時讀不到登入憑證，請稍後再試')
  const state = readApiSessionState()
  if (state.status === 'unreadable') throw new ApiError(0, '暫時讀不到登入憑證，請稍後再試')
  const session = state.status === 'ok' ? state.session : null
  if (!session) {
    // 已到期，或確定沒有憑證了（其他分頁登出，同步的事件還沒到）：都請 AuthProvider 的同步流程判定，不在這裡直接登出。
    // 到期一般會當成登入逾時；只存在目前頁面的憑證到期、而其他分頁剛改了共用憑證時，要先等補讀的結果
    requestApiSessionCheck()
    throw new ApiError(401, '登入已失效，請重新登入')
  }
  if (pageUserId !== undefined && session.user.id !== pageUserId) {
    // 憑證是另一位的：不可用對方的身分送出這個分頁的請求
    requestApiSessionCheck()
    throw new ApiError(401, '登入者已變更，請重新操作')
  }
  try {
    return await send(path, { ...options, token: session.token } as O)
  } catch (error) {
    // 這期間換了別的憑證時，被拒絕的是舊的憑證，不登出新的登入；
    // 讀不到存檔（用的是先前讀到的那一份）時先記下來，讀得到後確認存檔仍是這一份才登出
    if (error instanceof ApiError && error.status === 401) reportRejectedToken(session.token)
    throw error
  }
}
