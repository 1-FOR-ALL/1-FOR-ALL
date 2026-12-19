import type { Department, Role, User } from '../types'

/**
 * 改用後端 API 登入時的登入憑證與登入者資料，存在 localStorage（同一個瀏覽器的分頁共用，和登入紀錄 eip.auth.v1 一樣）。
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
/** 最近一次讀到的存檔內容與解析結果：內容沒變時回傳同一個物件，畫面才不會因為每次讀到新物件而重畫 */
let cached: { raw: string; session: ApiSession | null } | null = null

const listeners = new Set<() => void>()
const emit = () => {
  for (const listener of [...listeners]) listener()
}

function readStored(): ApiSession | null {
  let raw: string | null
  try {
    raw = window.localStorage.getItem(API_SESSION_KEY)
  } catch {
    return null
  }
  if (raw === null) return null
  if (cached?.raw !== raw) cached = { raw, session: parse(raw) }
  return cached.session
}

/** 目前的登入憑證；沒有、格式不對或已到期時回傳 null */
export function readApiSession(now: number = Date.now()): ApiSession | null {
  const session = memory ?? readStored()
  return session && session.expiresAt > now ? session : null
}

export function writeApiSession(session: ApiSession) {
  try {
    window.localStorage.setItem(API_SESSION_KEY, JSON.stringify(session))
    memory = null
  } catch {
    memory = session
  }
  emit()
}

export function clearApiSession() {
  memory = null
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
