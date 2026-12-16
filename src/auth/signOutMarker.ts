/**
 * 「這個分頁已登出」的標記，存在 sessionStorage（每個分頁各一份，重新整理仍在）。
 * 有標記時，需登入守衛導向 /login 不記住原本的頁面：登出後按上一頁回到的頁面屬於上一位登入者，
 * 不應在下一位登入後被帶過去。登入時改成「未登出」。
 *
 * 瀏覽器可能只拒絕其中一種操作（例如寫得進去卻刪不掉），同一個分頁也可能有好幾份頁面
 * （整頁導覽後按上一頁，瀏覽器從往返快取還原舊頁面，舊頁面的記憶體還是當時的狀態）：
 * - 每次登出／登入都帶一個遞增的序號，目前頁面也記一份（inPage）
 * - 判斷時取序號較新的一份：自己寫不進去時以目前頁面為準；同分頁的其他頁面之後寫進去的，以存檔為準
 *
 * sessionStorage 寫不進去時，改把標記寫進 window.name 當備援（#48）。window.name 也是每個分頁各一份、重新整理與
 * 同網站換頁都保留，而且不受「封鎖本機儲存」影響。只記在目前頁面的話重新整理就沒了：登出後重新整理會以上一位的
 * 身分恢復登入（舊登入紀錄也清不掉時），登入後重新整理又會被舊的「已登出」標記當成登出（舊標記刪不掉時）。
 * 讀取時 sessionStorage 與 window.name 取序號較新的一份。
 */
const SIGNED_OUT_KEY = 'eip.auth.signedOut.v1'
/** window.name 裡的標記：一行 `eip.auth.signedOut.v1=<0|1>:<序號>`，其他內容原樣保留 */
const WINDOW_NAME_PATTERN = /(^|\n)eip\.auth\.signedOut\.v1=([01]):(\d+)(?=\n|$)/

interface Marker {
  signedOut: boolean
  /** 遞增序號（以時間為基準），越大越新；舊格式沒有序號時為 0 */
  at: number
}

/** 目前頁面最後一次標記的結果；null 表示這個頁面還沒有登出或登入過，以 sessionStorage 為準 */
let inPage: Marker | null = null

function readSession(): Marker | null {
  try {
    const match = /^([01])(?::(\d+))?$/.exec(window.sessionStorage.getItem(SIGNED_OUT_KEY) ?? '')
    return match ? { signedOut: match[1] === '1', at: Number(match[2] ?? 0) } : null
  } catch {
    return null
  }
}

function readWindowName(): Marker | null {
  const match = WINDOW_NAME_PATTERN.exec(window.name)
  return match ? { signedOut: match[2] === '1', at: Number(match[3]) } : null
}

/** 存下來的標記（重新整理後仍在）：sessionStorage 與 window.name 取序號較新的一份 */
function readStored(): Marker | null {
  const session = readSession()
  const named = readWindowName()
  if (!session || !named) return session ?? named
  return named.at > session.at ? named : session
}

function writeWindowName(marker: Marker) {
  const line = `${SIGNED_OUT_KEY}=${marker.signedOut ? 1 : 0}:${marker.at}`
  const rest = window.name.replace(WINDOW_NAME_PATTERN, '').replace(/^\n+/, '')
  window.name = rest ? `${line}\n${rest}` : line
}

/** 比這個分頁看過的序號都大，同一毫秒內連續操作也不會相同 */
function nextMarker(signedOut: boolean): Marker {
  const at = Math.max(Date.now(), (readStored()?.at ?? 0) + 1, (inPage?.at ?? 0) + 1)
  return { signedOut, at }
}

/**
 * 寫入 sessionStorage；寫不進去時改寫 window.name（序號較新，讀取時會蓋過 sessionStorage 裡的舊標記）。
 * window.name 裡較舊的標記不用清：讀取時取序號較新的一份。
 *
 * 登入（「未登出」）寫不進去時，另外刪掉 sessionStorage 裡舊的「已登出」標記：window.name 在同一個分頁先到外站、
 * 再從網址列回到本站時會被瀏覽器清掉，只靠它的話舊標記又會生效，登入後重新開啟本站被當成登出。
 * 登出寫不進去時照舊只寫 window.name（只刪掉舊的「未登出」不足以表示已登出）
 */
function store(marker: Marker) {
  try {
    window.sessionStorage.setItem(SIGNED_OUT_KEY, `${marker.signedOut ? 1 : 0}:${marker.at}`)
  } catch {
    writeWindowName(marker)
    if (marker.signedOut) return
    try {
      window.sessionStorage.removeItem(SIGNED_OUT_KEY)
    } catch {
      // 也刪不掉：只靠 window.name 的新標記（同網站重新整理仍讀得到）
    }
  }
}

export function markSignedOut() {
  inPage = nextMarker(true)
  store(inPage)
}

export function clearSignedOut() {
  inPage = nextMarker(false)
  store(inPage)
}

export function wasSignedOutHere(): boolean {
  const stored = readStored()
  if (inPage === null) return stored?.signedOut ?? false
  return stored !== null && stored.at > inPage.at ? stored.signedOut : inPage.signedOut
}

/** 測試用：清掉目前頁面的記憶，模擬重新整理（window.name 跟瀏覽器一樣保留） */
export function forgetSignOutInPage() {
  inPage = null
}

/** 測試用：清掉 window.name 裡的標記，模擬新開的分頁 */
export function clearSignOutWindowName() {
  window.name = window.name.replace(WINDOW_NAME_PATTERN, '').replace(/^\n+/, '')
}

/** 測試用：模擬同一個分頁的另一份頁面（例如整頁導覽後的新頁面）寫入標記，不動目前頁面的記憶 */
export function writeMarkerFromAnotherPage(signedOut: boolean) {
  const saved = inPage
  store(nextMarker(signedOut))
  inPage = saved
}
