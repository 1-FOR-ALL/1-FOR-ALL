/**
 * 「這個分頁已登出」的標記，存在 sessionStorage（每個分頁各一份，重新整理仍在）。
 * 有標記時，需登入守衛導向 /login 不記住原本的頁面：登出後按上一頁回到的頁面屬於上一位登入者，
 * 不應在下一位登入後被帶過去。登入時改成「未登出」。
 *
 * 瀏覽器可能只拒絕其中一種操作（例如寫得進去卻刪不掉），同一個分頁也可能有好幾份頁面
 * （整頁導覽後按上一頁，瀏覽器從往返快取還原舊頁面，舊頁面的記憶體還是當時的狀態）：
 * - 每次登出／登入都帶一個遞增的序號，目前頁面也記一份（inPage）
 * - 判斷時取序號較新的一份：自己寫不進去時以目前頁面為準；同分頁的其他頁面之後寫進去的，以存檔為準
 */
const SIGNED_OUT_KEY = 'eip.auth.signedOut.v1'

interface Marker {
  signedOut: boolean
  /** 遞增序號（以時間為基準），越大越新；舊格式沒有序號時為 0 */
  at: number
}

/** 目前頁面最後一次標記的結果；null 表示這個頁面還沒有登出或登入過，以 sessionStorage 為準 */
let inPage: Marker | null = null

function readStored(): Marker | null {
  try {
    const match = /^([01])(?::(\d+))?$/.exec(window.sessionStorage.getItem(SIGNED_OUT_KEY) ?? '')
    return match ? { signedOut: match[1] === '1', at: Number(match[2] ?? 0) } : null
  } catch {
    return null
  }
}

/** 比這個分頁看過的序號都大，同一毫秒內連續操作也不會相同 */
function nextMarker(signedOut: boolean): Marker {
  const at = Math.max(Date.now(), (readStored()?.at ?? 0) + 1, (inPage?.at ?? 0) + 1)
  return { signedOut, at }
}

/** 寫入 sessionStorage；成功回傳 true */
function store(marker: Marker): boolean {
  try {
    window.sessionStorage.setItem(SIGNED_OUT_KEY, `${marker.signedOut ? 1 : 0}:${marker.at}`)
    return true
  } catch {
    return false
  }
}

export function markSignedOut() {
  inPage = nextMarker(true)
  // 寫不進去：只記在目前頁面
  store(inPage)
}

export function clearSignedOut() {
  inPage = nextMarker(false)
  if (store(inPage)) return
  // 寫不進去：刪掉舊標記，重新整理後才不會被當成已登出；也刪不掉時只記在目前頁面
  try {
    window.sessionStorage.removeItem(SIGNED_OUT_KEY)
  } catch {
    // 只記在目前頁面
  }
}

export function wasSignedOutHere(): boolean {
  const stored = readStored()
  if (inPage === null) return stored?.signedOut ?? false
  return stored !== null && stored.at > inPage.at ? stored.signedOut : inPage.signedOut
}

/** 測試用：清掉目前頁面的記憶，模擬重新整理 */
export function forgetSignOutInPage() {
  inPage = null
}

/** 測試用：模擬同一個分頁的另一份頁面（例如整頁導覽後的新頁面）寫入標記，不動目前頁面的記憶 */
export function writeMarkerFromAnotherPage(signedOut: boolean) {
  const saved = inPage
  store(nextMarker(signedOut))
  inPage = saved
}
