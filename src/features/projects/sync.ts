/**
 * 後端模式下「重新讀取專案」的接點：ProjectsSync 掛載時登記，寫入與「重新載入」按鈕透過這裡觸發。
 * 示範模式沒有登記任何東西，呼叫了也沒有作用。
 */

interface Reloader {
  /** 重新讀取專案清單 */
  reload: () => Promise<void>
  /** 寫入開始前呼叫：讓已經發出、還沒回來的讀取作廢，避免它用舊的清單蓋掉這次寫入的結果 */
  invalidate: () => void
}

let current: Reloader | null = null

export function setProjectsReloader(reloader: Reloader | null) {
  current = reloader
}

export function reloadProjects(): Promise<void> {
  skipped = false
  return current ? current.reload() : Promise.resolve()
}

export function invalidateProjectLoads() {
  current?.invalidate()
}

/**
 * 後端模式下 store 裡的專案是為哪一位登入者讀的；示範模式是 null。
 * 換人的那一次渲染，store 還留著前一位的專案（畫面更新前才清掉），頁面用這個判斷「現在的清單還不能拿來用」。
 */
let owner: number | null = null
/** 登入者每換一次就加一：寫入送出時記下，回來時不一樣，就是前一位登入者送出的寫入 */
let session = 0

export function setProjectsOwner(userId: number | null) {
  if (owner !== userId) {
    session += 1
    // 前一位還沒回來的寫入不算在新登入者頭上，否則新登入者讀到的清單會一直不套用
    writes = 0
    skipped = false
  }
  owner = userId
}

export function projectsBelongTo(userId: number): boolean {
  return owner === null || owner === userId
}

/** 進行中的寫入數：有寫入還沒回來時，讀到的清單不套用（可能是寫到一半的狀態），寫入結束後會再讀一次 */
let writes = 0
/** 有讀到的清單因為寫入還沒回來而沒套用 */
let skipped = false

/** 寫入開始；回傳的編號在結束時交回來 */
export function beginProjectWrite(): number {
  writes += 1
  return session
}

/** 寫入結束。登入者已經換人時，這筆寫入的計數在換人時就歸零了，不再扣一次 */
export function endProjectWrite(startedIn: number) {
  if (startedIn === session) writes = Math.max(0, writes - 1)
}

/** 這筆寫入送出之後登入者有沒有換人：換了，結果就不能放進現在的清單 */
export function isProjectWriteStale(startedIn: number): boolean {
  return startedIn !== session
}

/** 讀到的清單因為寫入還沒回來而沒套用時呼叫 */
export function skipProjectLoad() {
  skipped = true
}

/** 寫入失敗、不會另外重新讀取時呼叫：先前有清單沒套用、現在也沒有其他寫入在等，就補讀一次 */
export function catchUpProjects() {
  if (skipped && writes === 0) void reloadProjects()
}

export function hasPendingProjectWrite(): boolean {
  return writes > 0
}
