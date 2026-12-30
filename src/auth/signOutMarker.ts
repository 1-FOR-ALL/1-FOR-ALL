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
 *
 * 「已登出」的標記可以附一段備註（SignOutNote）：後端模式手動登出時還沒做完、或之後要用來比對的事，
 * 跟標記存在同一筆，重新整理後接著處理；標記被下一次登入或登出換掉時備註一起消失，不會套用到別次登出。
 * 備註只放員工 ID 與憑證的雜湊值，不放 access token（window.name 換到別的網站時對方讀得到）。
 */
const SIGNED_OUT_KEY = 'eip.auth.signedOut.v1'
/**
 * window.name 裡的標記：放在最前面的一行 `eip.auth.signedOut.v1=<0|1>:<序號>`，後面接一個換行與原本的內容。
 * 移除時只拿掉這一行和它後面那一個換行，原本的內容（包含開頭的換行）一字不差保留
 */
const WINDOW_NAME_PATTERN = /^eip\.auth\.signedOut\.v1=([01]):(\d+)(?::([a-z0-9,]+))?(?:\n|$)/

/**
 * 手動登出的備註（後端模式），三種最多只會有一種：
 * - pendingUserId：登出時讀不到共用存檔，還沒核對要不要清除憑證；值是登出的員工 ID（存檔裡是這一位的才清除）
 * - pendingKeep：登出的是只存在這個頁面的登入，當時讀不到共用存檔，還沒記下存檔裡留著哪一份憑證
 * - left：登出時留在共用存檔裡的那一份憑證的雜湊值；存檔裡還是這一份時，這個分頁維持登出
 */
export interface SignOutNote {
  pendingUserId?: number
  pendingKeep?: boolean
  left?: string
}

interface Marker {
  signedOut: boolean
  /** 遞增序號（以時間為基準），越大越新；舊格式沒有序號時為 0 */
  at: number
  /** 只有「已登出」的標記會有 */
  note?: SignOutNote
}

/** 備註寫成 `p<員工 ID>`、`k`、`l<雜湊值>`，用逗號分隔；沒有內容時回傳空字串 */
function encodeNote(note: SignOutNote | undefined): string {
  if (!note) return ''
  const parts: string[] = []
  if (note.pendingUserId !== undefined) parts.push(`p${note.pendingUserId}`)
  if (note.pendingKeep) parts.push('k')
  if (note.left) parts.push(`l${note.left}`)
  return parts.join(',')
}

function decodeNote(raw: string | undefined): SignOutNote | undefined {
  if (!raw) return undefined
  const note: SignOutNote = {}
  for (const part of raw.split(',')) {
    if (/^p\d+$/.test(part)) note.pendingUserId = Number(part.slice(1))
    else if (part === 'k') note.pendingKeep = true
    else if (/^l[0-9a-z]+$/.test(part)) note.left = part.slice(1)
  }
  return Object.keys(note).length > 0 ? note : undefined
}

/** 標記的內容：`<0|1>:<序號>`，有備註時再接 `:<備註>` */
function encodeMarker(marker: Marker): string {
  const note = marker.signedOut ? encodeNote(marker.note) : ''
  return `${marker.signedOut ? 1 : 0}:${marker.at}${note ? `:${note}` : ''}`
}

function decodeMarker(signedOut: string, at: string | undefined, note: string | undefined): Marker {
  const marker: Marker = { signedOut: signedOut === '1', at: Number(at ?? 0) }
  const decoded = marker.signedOut ? decodeNote(note) : undefined
  if (decoded) marker.note = decoded
  return marker
}

/** 目前頁面最後一次標記的結果；null 表示這個頁面還沒有登出或登入過，以 sessionStorage 為準 */
let inPage: Marker | null = null
/** 目前頁面最後一次標記是 markSignedInThisPageOnly（登入了，但新的登入者沒存進 localStorage） */
let inPageOnly = false

/** 這次讀取 sessionStorage 拋錯：不知道裡面有沒有標記，不可當成「沒有標記」 */
const UNREADABLE = 'unreadable'

function readSession(): Marker | null | typeof UNREADABLE {
  try {
    const match = /^([01])(?::(\d+)(?::([a-z0-9,]+))?)?$/.exec(window.sessionStorage.getItem(SIGNED_OUT_KEY) ?? '')
    return match ? decodeMarker(match[1], match[2], match[3]) : null
  } catch {
    return UNREADABLE
  }
}

function readWindowName(): Marker | null {
  const match = WINDOW_NAME_PATTERN.exec(window.name)
  return match ? decodeMarker(match[1], match[2], match[3]) : null
}

/** window.name 去掉標記後的原本內容 */
function windowNameWithoutMarker(): string {
  return window.name.replace(WINDOW_NAME_PATTERN, '')
}

/**
 * 存下來的標記（重新整理後仍在），只讀一次：window.name 有標記時以它為準，否則讀 sessionStorage（讀不到時回傳 UNREADABLE）。
 * window.name 的標記一定比 sessionStorage 的新：只有寫不進 sessionStorage 時才寫 window.name，而 sessionStorage 寫入成功時
 * 會清掉 window.name 的標記。所以不必比較兩邊的序號：登出時讀不到 sessionStorage（不知道舊標記的序號）、時鐘又倒退時，
 * 新的 window.name 標記序號可能比較小，比較序號反而會選回 sessionStorage 裡舊的標記
 */
function readStoredOnce(): Marker | null | typeof UNREADABLE {
  return readWindowName() ?? readSession()
}

/** 存下來的標記；讀不到時當成沒有（只用來算下一個序號） */
function readStored(): Marker | null {
  const stored = readStoredOnce()
  return stored === UNREADABLE ? null : stored
}

function writeWindowName(marker: Marker) {
  const line = `${SIGNED_OUT_KEY}=${encodeMarker(marker)}`
  const rest = windowNameWithoutMarker()
  window.name = rest ? `${line}\n${rest}` : line
}

/** 比這個分頁看過的序號都大，同一毫秒內連續操作也不會相同 */
function nextMarker(signedOut: boolean): Marker {
  const at = Math.max(Date.now(), (readStored()?.at ?? 0) + 1, (inPage?.at ?? 0) + 1)
  return { signedOut, at }
}

/**
 * 寫入 sessionStorage；寫不進去時改寫 window.name（序號較新，讀取時會蓋過 sessionStorage 裡的舊標記）。
 * 寫進 sessionStorage 時順便清掉 window.name 裡較舊的備援標記：留著的話，之後 sessionStorage 被清掉（例如清除網站資料）
 * 再重新載入時，舊標記又會生效。
 *
 * 登入（「未登出」）寫不進去時，另外刪掉 sessionStorage 裡舊的「已登出」標記：window.name 在同一個分頁先到外站、
 * 再從網址列回到本站時會被瀏覽器清掉，只靠它的話舊標記又會生效，登入後重新開啟本站被當成登出。
 * 登出寫不進去時照舊只寫 window.name（只刪掉舊的「未登出」不足以表示已登出）
 */
function store(marker: Marker) {
  try {
    window.sessionStorage.setItem(SIGNED_OUT_KEY, encodeMarker(marker))
    if (readWindowName()) window.name = windowNameWithoutMarker()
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

/** 記下「已登出」，可附備註；回傳這次登出的序號（之後更新備註、確認還是不是同一次登出時用） */
export function markSignedOut(note?: SignOutNote): number {
  inPageOnly = false
  inPage = nextMarker(true)
  if (note && encodeNote(note)) inPage.note = note
  store(inPage)
  return inPage.at
}

export function clearSignedOut() {
  inPageOnly = false
  inPage = nextMarker(false)
  store(inPage)
}

/**
 * 登入了，但新的登入者沒有存進 localStorage（瀏覽器拒絕寫入）：只在目前頁面算登入，存下來的標記是「已登出」。
 * 存成「未登出」的話，重新整理時會讀到 localStorage 裡仍是上一位的登入紀錄，以上一位的身分恢復登入；
 * 存成「已登出」則重新整理後回到登入頁。目前頁面記同一個序號：序號相同時以目前頁面為準，所以這個頁面仍是登入狀態；
 * 同分頁其他頁面之後寫進的標記序號一定比它大，會蓋過去。不可記成比實際寫入大的序號（例如 +1）：其他頁面登出時
 * 時鐘剛好相同或較早，登出的序號就會等於這個沒寫進任何地方的序號，被當成較舊的標記
 *
 * note：後端模式用，記下這時共用存檔裡是哪一份憑證（見 SignOutNote 的 left、pendingKeep）。重新整理後這個分頁是登出狀態，
 * 存檔裡還是那一份時（只是被更新了姓名、角色）維持登出，不會變成存檔裡的上一位
 */
export function markSignedInThisPageOnly(note?: SignOutNote) {
  const stored = nextMarker(true)
  if (note && encodeNote(note)) stored.note = note
  store(stored)
  inPage = { signedOut: false, at: stored.at }
  inPageOnly = true
}

/**
 * 這個分頁的登出狀態，只讀一次存下來的標記（分兩次讀的話，第二次才讀不到時會誤判成沒有標記）：
 * - unknown：這次讀不到 sessionStorage、window.name 也沒有標記。不知道這個分頁有沒有登出，也不知道同分頁其他頁面
 *   有沒有寫下更新的標記：呼叫端不可依存檔恢復登入（標記可能是「已登出」，存檔裡是上一位），也不可寫下任何標記
 * - thisPageOnly：目前頁面是「只在目前頁面登入」，而且之後沒有更新的登出或登入（同分頁其他頁面寫進的標記序號較新時就不成立）。
 *   存檔裡仍是上一位，不能依存檔決定登入者：例如按上一頁從往返快取還原這個頁面時，要維持目前的登入者
 * - signedOut／signedIn：目前頁面與存下來的標記取序號較新的一份（序號相同時以目前頁面為準）
 */
export type SignOutState = 'unknown' | 'thisPageOnly' | 'signedOut' | 'signedIn'

export function signOutState(): SignOutState {
  const stored = readStoredOnce()
  if (stored === UNREADABLE) return 'unknown'
  if (inPage === null) return stored?.signedOut ? 'signedOut' : 'signedIn'
  if (stored !== null && stored.at > inPage.at) return stored.signedOut ? 'signedOut' : 'signedIn'
  if (inPageOnly) return 'thisPageOnly'
  return inPage.signedOut ? 'signedOut' : 'signedIn'
}

/** 目前生效的「已登出」標記（判斷方式同 signOutState）；不是已登出時為 null */
function currentSignedOutMarker(stored: Marker | null): Marker | null {
  if (inPage === null || (stored !== null && stored.at > inPage.at)) return stored?.signedOut ? stored : null
  return !inPageOnly && inPage.signedOut ? inPage : null
}

/**
 * 這個分頁目前生效的那次登出：序號與備註。不是已登出時為 null；讀不到存下來的標記時為 unknown
 * （不知道同分頁其他頁面有沒有寫下更新的標記）
 */
export function signOutRecord(): { at: number; note: SignOutNote | undefined } | null | 'unknown' {
  const stored = readStoredOnce()
  if (stored === UNREADABLE) return 'unknown'
  const current = currentSignedOutMarker(stored)
  return current ? { at: current.at, note: current.note } : null
}

/**
 * 更新序號為 at 的那次登出的備註（undefined 表示清掉）。目前生效的已不是那次登出（之後登入過，或同分頁其他頁面
 * 寫下了更新的標記）、或這次讀不到存下來的標記時不動：不可用舊的登出蓋掉更新的標記
 */
export function updateSignOutNote(at: number, note: SignOutNote | undefined) {
  const stored = readStoredOnce()
  if (stored === UNREADABLE) return
  const current = currentSignedOutMarker(stored)
  if (current === null || current.at !== at) return
  inPageOnly = false
  inPage = { signedOut: true, at }
  if (note && encodeNote(note)) inPage.note = note
  store(inPage)
}

export function wasSignedOutHere(): boolean {
  return signOutState() === 'signedOut'
}

/** 測試用：清掉目前頁面的記憶，模擬重新整理（window.name 跟瀏覽器一樣保留） */
export function forgetSignOutInPage() {
  inPage = null
  inPageOnly = false
}

/** 測試用：清掉 window.name 裡的標記，模擬新開的分頁 */
export function clearSignOutWindowName() {
  window.name = windowNameWithoutMarker()
}

/**
 * 測試用：模擬同一個分頁的另一份頁面（例如整頁導覽後的新頁面）寫入標記，不動目前頁面的記憶。
 * 另一份頁面看不到目前頁面的記憶，序號只依時間與存下來的標記決定
 */
export function writeMarkerFromAnotherPage(signedOut: boolean) {
  const saved = inPage
  inPage = null
  store(nextMarker(signedOut))
  inPage = saved
}
