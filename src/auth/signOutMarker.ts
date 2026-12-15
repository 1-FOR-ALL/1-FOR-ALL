/**
 * 「這個分頁已登出」的標記，存在 sessionStorage（每個分頁各一份，重新整理仍在）。
 * 有標記時，需登入守衛導向 /login 不記住原本的頁面：登出後按上一頁回到的頁面屬於上一位登入者，
 * 不應在下一位登入後被帶過去。登入時清掉標記。
 *
 * 瀏覽器可能只拒絕其中一種操作（例如寫得進去卻刪不掉）：
 * - 目前頁面一律以最後一次登出／登入為準（inPage），不受寫不進去或刪不掉的影響
 * - 刪不掉時改寫成 '0'，重新整理後也不會被舊標記當成已登出
 */
const SIGNED_OUT_KEY = 'eip.auth.signedOut.v1'

/** 目前頁面最後一次標記的結果；null 表示這個頁面還沒有登出或登入過，以 sessionStorage 為準 */
let inPage: boolean | null = null

export function markSignedOut() {
  inPage = true
  try {
    window.sessionStorage.setItem(SIGNED_OUT_KEY, '1')
  } catch {
    // 寫不進去：只記在目前頁面
  }
}

export function clearSignedOut() {
  inPage = false
  try {
    window.sessionStorage.removeItem(SIGNED_OUT_KEY)
  } catch {
    // 刪不掉：改寫成不是 '1' 的值，重新整理後才不會被舊標記當成已登出
    try {
      window.sessionStorage.setItem(SIGNED_OUT_KEY, '0')
    } catch {
      // 兩種都不行：只記在目前頁面
    }
  }
}

export function wasSignedOutHere(): boolean {
  if (inPage !== null) return inPage
  try {
    return window.sessionStorage.getItem(SIGNED_OUT_KEY) === '1'
  } catch {
    return false
  }
}

/** 測試用：清掉目前頁面的記憶，模擬重新整理 */
export function forgetSignOutInPage() {
  inPage = null
}
