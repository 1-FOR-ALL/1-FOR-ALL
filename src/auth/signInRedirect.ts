/** 導向登入頁時放在 router location state 的資料 */
export interface SignInRedirectState {
  /** 原本要去的完整路徑（path + query + hash） */
  from: string
  /**
   * 後端模式：這次導向發生在登入逾時還沒確認的期間（見 AuthProvider 的 unconfirmedTimeout），值是那次逾時的識別值。
   * 之後確認其實是同分頁較新的頁面登出或換人登入時，這個識別值會被作廢，from 不再採用（那是上一位登入者的頁面）
   */
  pendingTimeout?: number
}

let lastTimeoutId = 0
/** 還沒確認的那次登入逾時；null 表示沒有 */
let pendingTimeoutId: number | null = null
/** 已作廢的識別值：帶著它的 from 不再採用 */
const discardedTimeouts = new Set<number>()

/** AuthProvider 用：開始一次還沒確認的登入逾時，之後導向登入頁的 state 都帶上它的識別值 */
export function beginUnconfirmedRedirect() {
  lastTimeoutId += 1
  pendingTimeoutId = lastTimeoutId
}

/**
 * AuthProvider 用：還沒確認的登入逾時有結果了。
 * keep 為 true（確定是登入逾時，或在這個頁面重新登入）：已記下的 from 照常採用；
 * 為 false（其實是較新的登出或換人登入）：作廢，登入後回首頁
 */
export function settleUnconfirmedRedirect(keep: boolean) {
  if (pendingTimeoutId !== null && !keep) discardedTimeouts.add(pendingTimeoutId)
  pendingTimeoutId = null
}

/** RequireAuth 用：目前還沒確認的那次登入逾時的識別值；沒有時為 undefined */
export function unconfirmedRedirectId(): number | undefined {
  return pendingTimeoutId ?? undefined
}

/** 測試用：清掉記在頁面裡的識別值，模擬重新整理 */
export function forgetSignInRedirects() {
  pendingTimeoutId = null
  discardedTimeouts.clear()
}

/**
 * 登入後要回去的頁面：只接受站內路徑（以 / 開頭且不是 //），其他一律回首頁。
 * 帶著已作廢識別值的 from（見 SignInRedirectState.pendingTimeout）也回首頁
 */
export function safeRedirectTarget(state: unknown): string {
  const { from, pendingTimeout } = (state as { from?: unknown; pendingTimeout?: unknown } | null) ?? {}
  if (typeof pendingTimeout === 'number' && discardedTimeouts.has(pendingTimeout)) return '/'
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/'
}
