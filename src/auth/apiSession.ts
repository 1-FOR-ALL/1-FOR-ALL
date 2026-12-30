import type { Department, Role, User } from '../types'

/**
 * 改用後端 API 登入時的登入憑證與登入者資料，存在 localStorage（同一個瀏覽器的分頁共用）。
 * 後端模式下這一筆是共用登入狀態的唯一來源：登入者、token、到期時間都從這裡取，不讀示範模式的登入紀錄 eip.auth.v1
 * （兩個鍵分開寫時，任何一個寫入失敗都會讓共用存檔變成「甲的憑證配乙的登入紀錄」）。
 * 沒有設定後端網址（示範模式）時不會用到。
 */
export const API_SESSION_KEY = 'eip.auth.session.v1'

export interface ApiSession {
  /** 後端簽發的 access token */
  token: string
  /** token 到期時間（毫秒）；過了就視為沒有登入憑證 */
  expiresAt: number
  /** 登入者；來自 GET /api/auth/me */
  user: User
}

const ROLES: readonly Role[] = ['admin', 'manager', 'employee']
const DEPARTMENTS: readonly Department[] = ['hr', 'finance', 'sales', 'marketing', 'it']

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

function isUser(value: unknown): value is User {
  return (
    isRecord(value) &&
    typeof value.id === 'number' &&
    Number.isSafeInteger(value.id) &&
    typeof value.name === 'string' &&
    ROLES.includes(value.role as Role) &&
    (value.department === null || DEPARTMENTS.includes(value.department as Department))
  )
}

function parse(raw: string | null): ApiSession | null {
  if (!raw) return null
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isRecord(data) || typeof data.token !== 'string' || data.token === '' || typeof data.expiresAt !== 'number' || !isUser(data.user)) {
    return null
  }
  return { token: data.token, expiresAt: data.expiresAt, user: data.user }
}

/** 寫不進 localStorage（瀏覽器拒絕寫入）時改放在這裡：只在目前頁面有效，重新整理後要重新登入 */
let memory: ApiSession | null = null
/**
 * 最近一次讀到的存檔內容與解析結果：內容沒變時回傳同一個物件，畫面才不會因為每次讀到新物件而重畫。
 * 暫時讀不到存檔（瀏覽器拒絕讀取）時也沿用這一份，不把仍有效的登入當成沒有憑證
 */
let cached: { raw: string; session: ApiSession | null } | null = null

const listeners = new Set<() => void>()
const emit = () => {
  for (const listener of [...listeners]) listener()
}

/** 存檔裡的憑證；unreadable 表示這次讀取拋錯，session 是這個頁面最近一次讀到的內容（沒讀到過則為 null） */
function readStored(): { session: ApiSession | null; unreadable: boolean } {
  let raw: string | null
  try {
    raw = window.localStorage.getItem(API_SESSION_KEY)
  } catch {
    return { session: cached?.session ?? null, unreadable: true }
  }
  if (raw === null) {
    cached = null
    return { session: null, unreadable: false }
  }
  if (cached?.raw !== raw) cached = { raw, session: parse(raw) }
  return { session: cached.session, unreadable: false }
}

/**
 * 登入憑證的狀態，分清楚「沒有」「到期」和「暫時讀不到」：
 * - ok：有效的憑證。verified 為 false 表示這次讀不到存檔，憑證是這個頁面先前讀到的那一份：
 *   可以繼續顯示與使用，但存檔裡可能已經換成別的憑證（其他分頁重新登入），不可據此清除共用的存檔
 * - expired：這次確實讀到、已到期的憑證
 * - none：確定沒有憑證（沒存過、已清除或格式不對）
 * - unreadable：這次讀不到存檔，手上也沒有還有效的憑證（沒讀到過，或先前讀到的那一份已到期）：
 *   不知道存檔裡現在是什麼，不可當成沒有憑證或已到期
 */
export type ApiSessionState = { status: 'ok'; session: ApiSession; verified: boolean } | { status: 'expired' | 'none' | 'unreadable' }

function stateOf({ session, unreadable }: { session: ApiSession | null; unreadable: boolean }, now: number): ApiSessionState {
  if (session && session.expiresAt > now) return { status: 'ok', session, verified: !unreadable }
  if (unreadable) return { status: 'unreadable' }
  return { status: session ? 'expired' : 'none' }
}

/** 這個頁面目前使用的登入憑證：只存在目前頁面的那一份（寫不進存檔時）優先，否則是存檔裡的 */
export function readApiSessionState(now: number = Date.now()): ApiSessionState {
  return stateOf(memory ? { session: memory, unreadable: false } : readStored(), now)
}

/**
 * 共用存檔裡的登入憑證（不看只存在目前頁面的那一份）：其他分頁與重新整理後的頁面看到的就是這個。
 * 分頁同步、載入時決定登入者用這個。
 */
export function readSharedApiSessionState(now: number = Date.now()): ApiSessionState {
  return stateOf(readStored(), now)
}

/**
 * token 是不是目前確實讀到的登入憑證。後端拒絕某個 token（401）時用來決定要不要登出：
 * 這期間換了別的憑證，或這次讀不到存檔（不知道現在是哪一份）時回傳 false，不可因此清掉共用的存檔。
 */
export function isCurrentApiToken(token: string): boolean {
  const state = readApiSessionState()
  return state.status === 'ok' && state.verified && state.session.token === token
}

/** 目前的登入憑證；沒有、格式不對、已到期或讀不到時回傳 null（要分辨原因用 readApiSessionState） */
export function readApiSession(now: number = Date.now()): ApiSession | null {
  const state = readApiSessionState(now)
  return state.status === 'ok' ? state.session : null
}

/**
 * 存下登入憑證。寫不進 localStorage 時只放在目前頁面的記憶體，回傳 false：
 * 存檔裡可能還是舊的憑證，這次登入不可在重新整理後恢復（見 isApiSessionPersisted）。
 */
export function writeApiSession(session: ApiSession): boolean {
  let persisted: boolean
  try {
    const raw = JSON.stringify(session)
    window.localStorage.setItem(API_SESSION_KEY, raw)
    memory = null
    cached = { raw, session: parse(raw) }
    persisted = true
  } catch {
    memory = session
    persisted = false
  }
  emit()
  return persisted
}

/**
 * 向後端確認登入者後更新姓名、角色、部門。只在目前的憑證仍是送出請求時的那一份（token 相同）時更新：
 * - 憑證只存在目前頁面：只更新這個頁面的那一份
 * - 憑證在存檔裡：這次要確實讀到存檔、而且 token 相同才寫回。暫時讀不到時手上只有先前讀到的內容，
 *   存檔裡可能已是其他分頁的新憑證，寫回去會用舊 token 和舊到期時間蓋掉它，所以略過
 * 寫入失敗時也略過（不改成只存在目前頁面）。
 */
export function updateApiSessionUser(token: string, user: User) {
  if (memory) {
    if (memory.token !== token) return
    memory = { ...memory, user }
    emit()
    return
  }
  const { session, unreadable } = readStored()
  if (unreadable || !session || session.token !== token) return
  try {
    const raw = JSON.stringify({ ...session, user })
    window.localStorage.setItem(API_SESSION_KEY, raw)
    cached = { raw, session: parse(raw) }
  } catch {
    return
  }
  emit()
}

/** 目前的登入憑證有沒有存進 localStorage；false 表示只在目前頁面有效，重新整理後要重新登入 */
export function isApiSessionPersisted(): boolean {
  return memory === null
}

/**
 * 丟掉只存在目前頁面的登入憑證（寫不進存檔的那一份），存檔完全不動：
 * 這種登入到期時只結束這個頁面的登入，存檔裡是別的分頁的登入，不可一起清掉。
 */
export function dropUnpersistedApiSession() {
  if (memory === null) return
  memory = null
  emit()
}

/** 請訂閱者重新檢查登入憑證：憑證到期不會有任何事件，守衛發現時用這個通知 AuthProvider */
export function requestApiSessionCheck() {
  emit()
}

export function clearApiSession() {
  memory = null
  cached = null
  try {
    window.localStorage.removeItem(API_SESSION_KEY)
  } catch {
    try {
      // 刪不掉時改寫成空字串（讀取時視為沒有憑證）
      window.localStorage.setItem(API_SESSION_KEY, '')
    } catch {
      // 兩種都不行：憑證留在存檔裡，但登入紀錄與登出標記已經讓這個分頁維持登出
    }
  }
  emit()
}

/**
 * 憑證的雜湊值（cyrb53，十六進位）：只用來比對「是不是同一份憑證」，推不回 token。
 * 登出後要記住留在共用存檔裡的是哪一份時用它，不把 token 另外存一份
 */
export function tokenFingerprint(token: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < token.length; i += 1) {
    const code = token.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 2654435761)
    h2 = Math.imul(h2 ^ code, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16)
}

/**
 * 手動登出的結果：
 * - cleared：共用存檔裡的憑證已清除（或本來就沒有可用的）
 * - kept：存檔裡是另一位的憑證（其他分頁換人登入，這個頁面還沒收到通知），不動；token 是留下的那一份
 * - stuck：該清除卻清不掉（瀏覽器拒絕刪除，也拒絕改寫成空值），憑證還留在存檔裡；token 是留下的那一份
 * - pending：暫時讀不到存檔，不知道裡面是哪一份，先不動；讀得到後要再呼叫一次
 */
export type ApiSignOutResult = { status: 'cleared' } | { status: 'kept' | 'stuck'; token: string } | { status: 'pending' }

/**
 * 手動登出用：清除共用存檔裡屬於這次登出的憑證。token、userId 是這個頁面登出前採用的憑證與登入者。
 * - 存檔裡還是同一份（token 相同）→ 清除
 * - 存檔裡是同一位換發的新憑證（其他分頁以同一個帳號重新登入）→ 一併清除：登出的就是這個帳號
 * - 存檔裡是另一位的憑證 → 不是這個頁面的登入，不動
 * - 沒有可用的憑證（沒有或格式不對）→ 照常清除
 * - 暫時讀不到 → 不動，回傳 pending
 * 清除後再讀一次確認：憑證還在（清不掉）時回傳 stuck，呼叫端要記下這一份，之後不可因為它被更新就登入回去
 */
export function clearApiSessionOnSignOut(token: string | null, userId: number | null): ApiSignOutResult {
  const { session, unreadable } = readStored()
  if (unreadable) return { status: 'pending' }
  if (session && session.token !== token && session.user.id !== userId) return { status: 'kept', token: session.token }
  clearApiSession()
  const after = readStored()
  if (after.unreadable) return { status: 'pending' }
  if (after.session) return { status: 'stuck', token: after.session.token }
  return { status: 'cleared' }
}

/** 這個頁面寫入或清除，或其他分頁改了登入憑證時通知；回傳取消訂閱的函式 */
export function subscribeApiSession(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === API_SESSION_KEY) listener()
  }
  listeners.add(listener)
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

/** 測試用：清掉目前頁面記在記憶體的憑證，模擬重新整理 */
export function forgetApiSessionInPage() {
  memory = null
  cached = null
}
