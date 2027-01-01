import { authorizedRequest, userOfEmployee, type EmployeeDto } from '../../../auth/authApi'
import { ApiError } from '../../../lib/api/client'
import { departmentLabels } from '../../../types'
import { activeManagerOf, formatApiPhone, managerConflictText } from './rules'
import type { AdminUser, AdminUserStatus } from './types'
import {
  findTarget,
  GONE_TEXT,
  type BackendEvent,
  type ConfirmedChange,
  type EditedFields,
  type ResetPasswordResult,
  type UpdateOutcome,
  type UpdateStep,
  type UsersBackend,
  type WriteExtras,
} from './usersStore'

/**
 * 後端模式（設定了 VITE_API_BASE_URL）的人員資料：列表讀 GET /api/employees；
 * 新增、編輯、停用、啟用以最新名單檢查規則後，送 POST、PATCH、PUT account-status 到後端（見 employeesApiBackend）。
 */

/** GET /api/employees 的一筆員工；後端之後可能改回傳 status（草稿 Q3），目前是 account_status */
export type ApiEmployee = EmployeeDto & { status?: string | null; phone?: string | null }

/** 帳號狀態：status 優先，沒有時用 account_status；只有 disabled 是停用（locked 是登入失敗的暫時鎖定，帳號仍啟用） */
function statusOf(employee: ApiEmployee): AdminUserStatus {
  const raw = employee.status ?? employee.account_status
  return raw?.trim().toLowerCase() === 'disabled' ? 'disabled' : 'active'
}

/**
 * 後端員工 → 模組的 AdminUser。id、姓名、角色、部門沿用登入用的 userOfEmployee（id 先由 hasValidFields 檢查格式）；
 * 後端 id 不會重複使用，uid 固定為 api-<id>；電話為 null 或沒有時是空白
 */
export function employeeToAdminUser(employee: ApiEmployee): AdminUser {
  if (!hasValidFields(employee)) throw new ApiError(0, '伺服器回應的格式不正確')
  const user = userOfEmployee(employee)
  return {
    id: user.id,
    uid: `api-${user.id}`,
    name: user.name,
    role: user.role,
    department: user.department,
    jobTitle: employee.job_title ?? '',
    email: employee.email ?? '',
    phone: employee.phone ?? '',
    status: statusOf(employee),
  }
}

const isString = (value: unknown) => typeof value === 'string'
const isOptionalString = (value: unknown) => value == null || typeof value === 'string'

/**
 * 員工 id：後端契約是十進位數字的字串（例如 "12"），也接受數字型別的正整數；都必須是安全整數範圍內的正整數。
 * userOfEmployee 用 Number() 轉換，true、[5]、"0x10"、"1e3"、" 7 " 都會被轉成數字，所以在這裡先檢查原始值
 */
function isEmployeeId(value: unknown): boolean {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0
  return typeof value === 'string' && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value))
}

/** 欄位型別符合後端契約：id 是正整數，姓名與職等必須是字串，其他文字欄位可以是 null；型別不對時名單不能顯示（搜尋會出錯） */
function hasValidFields(employee: unknown): employee is ApiEmployee {
  if (typeof employee !== 'object' || employee === null) return false
  const item = employee as Record<string, unknown>
  return (
    isEmployeeId(item.id) &&
    isString(item.name) &&
    isString(item.job_grade) &&
    [item.department, item.job_title, item.email, item.phone, item.status, item.account_status].every(isOptionalString)
  )
}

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

/** 讀取名單；後端回 403 時先呼叫 onForbidden（版面收到 forbidden 後移除名單），再丟出讀取失敗 */
async function fetchEmployees(onForbidden: () => void): Promise<AdminUser[]> {
  let data: unknown
  try {
    data = await authorizedRequest<unknown>('/api/employees')
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) onForbidden()
    throw new EmployeesLoadError(loadFailureText(error))
  }
  if (!Array.isArray(data)) throw new EmployeesLoadError(API_INVALID_TEXT)
  let users: AdminUser[]
  try {
    users = data.map((item) => employeeToAdminUser(item as ApiEmployee))
  } catch {
    // 任一筆缺欄位、型別不對或 id 不對：整份視為格式錯誤，不顯示部分名單
    throw new EmployeesLoadError(API_INVALID_TEXT)
  }
  // id 重複時列表的 key、編輯頁籤會對不上：同樣視為格式錯誤
  if (new Set(users.map((user) => user.id)).size !== users.length) throw new EmployeesLoadError(API_INVALID_TEXT)
  return users
}

/** 重設密碼送出後沒有確定的答案：新密碼可能已生效，不重送 */
/** 重設密碼前讀不到名單：對話框裡沒有「重試」，請使用者再按一次「重設密碼」 */
export const API_RESET_LOAD_FAILED_TEXT = '無法連線到伺服器，請稍後再按「重設密碼」。伺服器剛啟動時可能需要將近一分鐘。'
export const API_RESET_UNKNOWN_TEXT = '無法確認密碼是否已重設，新密碼可能已經生效，請確認後再操作'

/** 部門或職等讀不到、或選的部門與角色在後端沒有對應的 id */
export const API_LOOKUP_FAILED_TEXT = '無法讀取後端的部門或角色資料，這次的變更沒有儲存，請稍後再試'
/** 寫入送出後沒有確定的答案（沒有回應、逾時、5xx）：請求可能已生效，不重送 */
export const API_OUTCOME_UNKNOWN_TEXT = '無法確認這次的變更是否已儲存，名單已重新讀取，請確認後再操作'
/** 同上，而且重讀名單也失敗：畫面上的名單可能不是最新的，請使用者先重試讀取 */
export const API_OUTCOME_UNKNOWN_REREAD_FAILED_TEXT = '無法確認這次的變更是否已儲存，也無法重新讀取名單。請先重試讀取名單，再確認結果。'

/** 部門代碼與角色 → 後端的 id */
interface Lookups {
  departments: Map<string, number>
  grades: Map<string, number>
}

class LookupError extends Error {}

/** GET /api/departments 或 /api/job-grades：{ id, name } 的陣列，name 轉小寫對應 id；格式不對時拋 LookupError */
async function fetchIdsByName(path: string): Promise<Map<string, number>> {
  let data: unknown
  try {
    data = await authorizedRequest<unknown>(path)
  } catch (error) {
    throw new LookupError(error instanceof Error ? error.message : String(error), { cause: error })
  }
  if (!Array.isArray(data)) throw new LookupError(INVALID_FORMAT_MESSAGE)
  const ids = new Map<string, number>()
  for (const item of data) {
    const record = item as Record<string, unknown> | null
    if (!record || typeof record.name !== 'string' || !isEmployeeId(record.id)) throw new LookupError(INVALID_FORMAT_MESSAGE)
    ids.set(record.name.trim().toLowerCase(), Number(record.id))
  }
  return ids
}

/** 這次寫入要送的請求 */
type WriteRequest =
  | { kind: 'add'; user: AdminUser }
  | { kind: 'update'; before: AdminUser; after: AdminUser }
  | { kind: 'status'; user: AdminUser; status: AdminUserStatus }

/**
 * 比對 step 算出的新名單與最新名單，找出要送的請求：多出來的人員是新增；狀態改變是停用或啟用；
 * 其他欄位改變是編輯。現有的 step 一次只會產生其中一種差異；沒有差異回傳 null（不送請求）
 */
function requestOf(latest: AdminUser[], next: AdminUser[]): WriteRequest | null {
  const added = next.find((user) => !latest.some((item) => item.id === user.id))
  if (added) return { kind: 'add', user: added }
  for (const after of next) {
    const before = latest.find((item) => item.id === after.id)
    if (!before) continue
    if (before.status !== after.status) return { kind: 'status', user: after, status: after.status }
    if (Object.keys(patchBody(before, after, null)).length > 0) return { kind: 'update', before, after }
  }
  return null
}

/** 空白的職稱與電話送 null；電話轉成 09XX-XXX-XXX（送出前已通過後端模式的電話檢查） */
const jobTitleValue = (text: string) => text.trim() || null
const phoneValue = (text: string) => formatApiPhone(text) ?? null

/** 部門與角色在後端的 id（部門代碼與角色就是後端部門與職等的 name）；lookups 為 null 時只用來判斷有沒有改（值為 0） */
function idsOf(user: AdminUser, lookups: Lookups | null): { job_grade_id: number; department_id: number | null } {
  if (!lookups) return { job_grade_id: 0, department_id: user.department ? 0 : null }
  const grade = lookups.grades.get(user.role)
  const department = user.department ? lookups.departments.get(user.department) : null
  if (grade === undefined || department === undefined) throw new LookupError(API_LOOKUP_FAILED_TEXT)
  return { job_grade_id: grade, department_id: department }
}

/**
 * PATCH 的 body：只帶和最新後端資料不同的欄位（Email 不能改，永遠不送）。
 * lookups 為 null 時部門與角色只標出有沒有改，不查 id（判斷要不要送請求、要不要讀部門與職等用）
 */
function patchBody(before: AdminUser, after: AdminUser, lookups: Lookups | null): Record<string, unknown> {
  const body: Record<string, unknown> = {}
  if (after.name !== before.name) body.name = after.name
  if (jobTitleValue(after.jobTitle) !== jobTitleValue(before.jobTitle)) body.job_title = jobTitleValue(after.jobTitle)
  if (phoneValue(after.phone) !== phoneValue(before.phone)) body.phone = phoneValue(after.phone)
  const ids = idsOf(after, lookups)
  if (after.role !== before.role) body.job_grade_id = ids.job_grade_id
  if (after.department !== before.department) body.department_id = ids.department_id
  return body
}

/** PATCH body 的欄位對應的人員欄位 */
const EDITED_FIELDS = {
  name: 'name',
  job_title: 'jobTitle',
  phone: 'phone',
  job_grade_id: 'role',
  department_id: 'department',
} as const satisfies Record<string, keyof EditedFields>

/** 編輯成功、重讀失敗時的已確認變更：只帶這次送出的欄位，值用後端回傳的人員 */
function editedChange(request: Extract<WriteRequest, { kind: 'update' }>, written: AdminUser): ConfirmedChange {
  const fields: EditedFields = {}
  for (const key of Object.keys(patchBody(request.before, request.after, null)) as (keyof typeof EDITED_FIELDS)[]) {
    const field = EDITED_FIELDS[key]
    ;(fields as Record<string, unknown>)[field] = written[field]
  }
  return { kind: 'update', id: written.id, uid: written.uid, fields }
}

/** 新增，或編輯改了角色或部門時，才需要部門與職等的 id */
function needsLookups(request: WriteRequest): boolean {
  if (request.kind === 'add') return true
  if (request.kind === 'status') return false
  const body = patchBody(request.before, request.after, null)
  return 'job_grade_id' in body || 'department_id' in body
}

/**
 * 後端模式的 backend：read 讀 GET /api/employees；transact 以最新名單執行 step，檢查通過後依名單差異送出一個寫入請求
 * （requestOf），成功後重讀名單當作 latest（重讀失敗時不帶 latest，改帶後端已確認的那一筆 change）。
 * 新增與編輯的 value 換成後端回傳的員工（新增的 id 是後端給的）。部門與職等的 id 第一次需要時才讀，留在這個 backend 裡。
 * 欄位錯誤、權限、目標已不存在照常回傳。沒有跨分頁通知（回到分頁時版面會重讀）。
 * 讀取或儲存前的檢查收到 403 時通知 forbidden（第一次開啟時還沒有訂閱者，由版面依 transact 的結果顯示）；寫入的 403 不通知
 */
export function employeesApiBackend(): UsersBackend {
  const listeners = new Set<(event: BackendEvent) => void>()
  const read = () => fetchEmployees(() => listeners.forEach((listener) => listener('forbidden')))
  let lookups: Promise<Lookups> | null = null
  const loadLookups = () => {
    lookups ??= Promise.all([fetchIdsByName('/api/departments'), fetchIdsByName('/api/job-grades')]).then(
      ([departments, grades]) => ({ departments, grades }),
      (error: unknown) => {
        lookups = null
        throw error
      },
    )
    return lookups
  }

  /** 送出寫入，回傳後端回傳的員工（停用、啟用沒有） */
  const send = async (request: WriteRequest, extras: WriteExtras | undefined): Promise<AdminUser | null> => {
    const ids = needsLookups(request) ? await loadLookups() : null
    if (request.kind === 'add') {
      const { user } = request
      const body = {
        employee_no: user.employeeNo ?? '',
        name: user.name,
        email: user.email,
        password: extras?.password ?? '',
        ...idsOf(user, ids),
        job_title: jobTitleValue(user.jobTitle),
        phone: phoneValue(user.phone),
      }
      return employeeToAdminUser(await authorizedRequest<ApiEmployee>('/api/employees', { method: 'POST', body }))
    }
    if (request.kind === 'update') {
      const body = patchBody(request.before, request.after, ids)
      return employeeToAdminUser(await authorizedRequest<ApiEmployee>(`/api/employees/${request.after.id}`, { method: 'PATCH', body }))
    }
    await authorizedRequest<unknown>(`/api/employees/${request.user.id}/account-status`, {
      method: 'PUT',
      body: { status: request.status },
    })
    return null
  }

  /**
   * 重設別人的密碼：先以最新名單確認目標仍是同一位，再送 PUT /api/employees/:id/password（成功回 204）。
   * 沒有確定答案時不重送；被拒絕時的原因和其他寫入相同。密碼只放在這次請求的 body，不寫進任何儲存
   */
  const resetPassword = async (target: { id: number; uid: string }, password: string): Promise<ResetPasswordResult> => {
    let latest: AdminUser[]
    try {
      latest = await read()
    } catch (error) {
      // 權限或格式問題沿用列表的說明；連不上等其他原因改成對話框能照做的說明（對話框沒有「重試」）
      const text = loadFailureText(error)
      return { ok: false, reason: text === API_FORBIDDEN_TEXT ? text : API_RESET_LOAD_FAILED_TEXT }
    }
    if (!findTarget(latest, target.id, target.uid)) return { ok: false, reason: GONE_TEXT, latest }
    try {
      await authorizedRequest<void>(`/api/employees/${target.id}/password`, { method: 'PUT', body: { new_password: password } })
      return { ok: true, latest }
    } catch (error) {
      if (!(error instanceof ApiError) || error.status === 0 || error.status >= 500)
        return { ok: false, reason: API_RESET_UNKNOWN_TEXT, latest }
      if (error.status === 403) return { ok: false, reason: API_WRITE_FORBIDDEN_TEXT, latest }
      if (error.status === 404) return { ok: false, reason: GONE_TEXT, latest }
      if (error.status === 401) return { ok: false, reason: API_SIGNED_OUT_TEXT, latest }
      return { ok: false, reason: API_REJECTED_TEXT, latest }
    }
  }

  return {
    persistent: true,
    apiMode: true,
    read,
    resetPassword,
    transact: async <T>(step: UpdateStep<T>, extras?: WriteExtras): Promise<UpdateOutcome<T>> => {
      // 每次讀名單前通知版面：結果的 latest 是哪一次讀取送出後的名單（見 WriteExtras.onRead）
      const readList = () => {
        extras?.onRead?.()
        return read()
      }
      let latest: AdminUser[]
      try {
        latest = await readList()
      } catch (error) {
        return { ok: false, kind: 'saveFailed', reason: loadFailureText(error) }
      }
      const result = step(latest, { empty: false })
      if (!result.ok) return { ...result, latest }
      if (result.write === false) return { ok: true, value: result.value, latest }
      const request = requestOf(latest, result.users)
      if (!request) return { ok: true, value: result.value, latest }
      let written: AdminUser | null
      try {
        written = await send(request, extras)
      } catch (error) {
        return writeFailure(error, request, latest, readList)
      }
      // 寫入後重讀後端名單。重讀失敗時不用寫入前的名單推算（期間可能已顯示其他人員更新後的狀態），
      // 只回傳後端已確認的這一筆，由版面套在畫面目前的名單上並提示名單可能不是最新的
      const value = (written ?? result.value) as T
      const change: ConfirmedChange =
        request.kind === 'status'
          ? { kind: 'status', id: request.user.id, uid: request.user.uid, status: request.status }
          : request.kind === 'update'
            ? editedChange(request, written!)
            : { kind: 'add', user: written! }
      const reloaded = await readList().catch(() => null)
      return reloaded ? { ok: true, value, latest: reloaded } : { ok: true, value, change }
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    close: () => {},
  }
}

/** 寫入被後端拒絕時的原因 */
export const API_EMAIL_TAKEN_TEXT = '這個 Email 已有人使用'
export const API_EMPLOYEE_NO_TAKEN_TEXT = '這個員工編號已有人使用'
export const API_LAST_ADMIN_TEXT = '這是最後一位啟用中的管理員，不能變更角色或停用'
export const API_SELF_CHANGE_TEXT = '不能變更自己的角色與部門'
export const API_WRITE_FORBIDDEN_TEXT = '你沒有權限變更這位人員'
export const API_REJECTED_TEXT = '後端不接受這次的資料，這次的變更沒有儲存'
export const API_SIGNED_OUT_TEXT = '登入已失效，請重新登入'

/** 寫入的目標人員（主管衝突時用來找部門） */
const targetOf = (request: WriteRequest) => (request.kind === 'update' ? request.after : request.user)

/**
 * 寫入失敗的結果。被拒絕（4xx）時不重送，草稿與頁籤由畫面保留：
 * 重複的 Email、員工編號與主管衝突是欄位錯誤（啟用時主管衝突是原因），其他是原因；目標不存在是 gone。
 * 沒有確定答案（沒有回應、逾時、5xx、成功但回應格式不對）時請求可能已生效：不重送、重讀名單並說明；
 * 重讀也失敗時不帶 latest（版面把名單標成可能不是最新的並提供只重讀的「重試」）。
 * 目標不存在與主管衝突後也會重讀；重讀失敗時同樣不帶 latest，不把寫入前讀到的名單當成最新的結果
 * （期間畫面可能已顯示其他人員更新後的狀態）。
 * 寫入的 403 只代表這一筆不能改，不發出 forbidden、不移除名單
 */
async function writeFailure<T>(
  error: unknown,
  request: WriteRequest,
  latest: AdminUser[],
  read: () => Promise<AdminUser[]>,
): Promise<UpdateOutcome<T>> {
  const reread = () => read().catch(() => undefined)
  if (error instanceof LookupError) return { ok: false, kind: 'saveFailed', reason: API_LOOKUP_FAILED_TEXT, latest }
  if (!(error instanceof ApiError) || error.status === 0 || error.status >= 500) {
    const reloaded = await read().catch(() => null)
    if (!reloaded) return { ok: false, kind: 'saveFailed', reason: API_OUTCOME_UNKNOWN_REREAD_FAILED_TEXT }
    return { ok: false, kind: 'saveFailed', reason: API_OUTCOME_UNKNOWN_TEXT, latest: reloaded }
  }
  const blocked = (reason: string, users: AdminUser[] | undefined): UpdateOutcome<T> => ({
    ok: false,
    kind: 'blocked',
    reason,
    latest: users,
  })
  if (error.status === 409 && error.code === 'EMAIL_TAKEN')
    return { ok: false, kind: 'invalid', errors: { email: API_EMAIL_TAKEN_TEXT }, latest }
  if (error.status === 409 && error.code === 'EMPLOYEE_NO_TAKEN') {
    return { ok: false, kind: 'invalid', errors: { employeeNo: API_EMPLOYEE_NO_TAKEN_TEXT }, latest }
  }
  if (error.status === 409 && error.code === 'MANAGER_EXISTS') {
    // 重讀名單找出那位主管；找不到（例如被鎖定）或名單讀不到時只說部門已有主管，不從寫入前的名單推斷是誰
    const users = await reread()
    const target = targetOf(request)
    const department = target.department
    const manager = department && users ? activeManagerOf(users, department, target.id) : undefined
    const text = !department
      ? API_REJECTED_TEXT
      : manager
        ? managerConflictText(department, manager)
        : `${departmentLabels[department]}已有啟用中的主管`
    if (request.kind === 'status') return blocked(`${text}，請先調整後再啟用`, users)
    return { ok: false, kind: 'invalid', errors: { department: text }, latest: users }
  }
  if (error.status === 409 && error.code === 'LAST_ADMIN') return blocked(API_LAST_ADMIN_TEXT, latest)
  if (error.status === 403 && error.code === 'SELF_CHANGE') return blocked(API_SELF_CHANGE_TEXT, latest)
  if (error.status === 403) return blocked(API_WRITE_FORBIDDEN_TEXT, latest)
  if (error.status === 404) return { ok: false, kind: 'gone', reason: GONE_TEXT, latest: await reread() }
  if (error.status === 401) return blocked(API_SIGNED_OUT_TEXT, latest)
  return blocked(API_REJECTED_TEXT, latest)
}
