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

export function setProjectsOwner(userId: number | null) {
  owner = userId
}

export function projectsBelongTo(userId: number): boolean {
  return owner === null || owner === userId
}

/** 進行中的寫入數：有寫入還沒回來時，讀到的清單不套用（可能是寫到一半的狀態），寫入結束後會再讀一次 */
let writes = 0

export function beginProjectWrite() {
  writes += 1
}

export function endProjectWrite() {
  writes = Math.max(0, writes - 1)
}

export function hasPendingProjectWrite(): boolean {
  return writes > 0
}
