/**
 * 還沒確認的登入逾時期間記下的原本頁面：路徑和那次逾時的識別值放在同一個值裡。
 * 登入模組換頁時只原樣轉交 from（忘記密碼、強制改密碼、返回登入），識別值跟著 from 走才不會在轉交時掉了
 */
export interface UnconfirmedFrom {
  /** 原本要去的完整路徑（path + query + hash） */
  path: string
  /** 那次還沒確認的登入逾時（見 AuthProvider 的 unconfirmedTimeout）的識別值 */
  pendingTimeout: string
}

/** 導向登入頁時放在 router location state 的資料 */
export interface SignInRedirectState {
  /**
   * 原本要去的完整路徑（path + query + hash）。
   * 後端模式下，導向發生在登入逾時還沒確認的期間時是 UnconfirmedFrom：之後確認其實是同分頁較新的頁面登出或換人登入時
   * 不再採用（那是上一位登入者的頁面）。它只有在這個頁面記得識別值「還在等確認」或「已確認保留」時才採用：這些都只記在
   * 頁面記憶體，重新整理後（路由狀態還在、記憶體清空）一律不採用，不會讓已作廢的 from 又生效
   */
  from: string | UnconfirmedFrom
}

/** 還沒確認的那次登入逾時；null 表示沒有 */
let pendingTimeoutId: string | null = null
/** 已確認保留的識別值：帶著它的 from 照常採用 */
const keptTimeouts = new Set<string>()

/**
 * AuthProvider 用：開始一次還沒確認的登入逾時，之後導向登入頁時記下的 from 都帶上它的識別值。
 * 識別值不可和重新整理前的重複（路由狀態裡可能還留著舊的），所以不用從 1 起算的流水號
 */
export function beginUnconfirmedRedirect() {
  pendingTimeoutId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

/**
 * AuthProvider 用：還沒確認的登入逾時有結果了。
 * keep 為 true（確定是登入逾時、共用存檔裡還是同一位，或原本那一位在這個頁面重新登入）：已記下的 from 照常採用；
 * 為 false（其實是較新的登出或換人登入，包含另一位在這個頁面登入）：不再採用，登入後回首頁
 */
export function settleUnconfirmedRedirect(keep: boolean) {
  if (pendingTimeoutId !== null && keep) keptTimeouts.add(pendingTimeoutId)
  pendingTimeoutId = null
}

/** RequireAuth 用：目前還沒確認的那次登入逾時的識別值；沒有時為 undefined */
export function unconfirmedRedirectId(): string | undefined {
  return pendingTimeoutId ?? undefined
}

/** 測試用：清掉記在頁面裡的識別值，模擬重新整理 */
export function forgetSignInRedirects() {
  pendingTimeoutId = null
  keptTimeouts.clear()
}

/**
 * 登入後要回去的頁面：只接受站內路徑（以 / 開頭且不是 //），其他一律回首頁。
 * from 是 UnconfirmedFrom 時，要這個頁面記得它的識別值還在等確認或已確認保留才採用，否則回首頁
 */
export function safeRedirectTarget(state: unknown): string {
  let from = (state as { from?: unknown } | null)?.from
  if (typeof from === 'object' && from !== null) {
    const { path, pendingTimeout } = from as Partial<Record<keyof UnconfirmedFrom, unknown>>
    if (typeof pendingTimeout !== 'string') return '/'
    if (pendingTimeout !== pendingTimeoutId && !keptTimeouts.has(pendingTimeout)) return '/'
    from = path
  }
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/'
}
