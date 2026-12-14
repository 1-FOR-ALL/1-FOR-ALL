/**
 * 「這個分頁已登出」的標記，存在 sessionStorage（每個分頁各一份，重新整理仍在）。
 * 有標記時，需登入守衛導向 /login 不記住原本的頁面：登出後按上一頁回到的頁面屬於上一位登入者，
 * 不應在下一位登入後被帶過去。登入時清掉標記。瀏覽器封鎖本機儲存時只記在目前頁面。
 */
const SIGNED_OUT_KEY = 'eip.auth.signedOut.v1'

let inMemory = false

export function markSignedOut() {
  inMemory = true
  try {
    window.sessionStorage.setItem(SIGNED_OUT_KEY, '1')
  } catch {
    // 只記在目前頁面
  }
}

export function clearSignedOut() {
  inMemory = false
  try {
    window.sessionStorage.removeItem(SIGNED_OUT_KEY)
  } catch {
    // 只記在目前頁面
  }
}

export function wasSignedOutHere(): boolean {
  try {
    return window.sessionStorage.getItem(SIGNED_OUT_KEY) === '1'
  } catch {
    return inMemory
  }
}
