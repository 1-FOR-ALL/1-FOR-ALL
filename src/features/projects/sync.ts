import type { Project } from './types'

/**
 * 後端模式下「重新讀取專案」的接點：ProjectsSync 掛載時登記，寫入與「重新載入」按鈕透過這裡觸發。
 * 示範模式沒有登記任何東西，呼叫了也沒有作用。
 */

interface Reloader {
  /** 重新讀取專案清單 */
  reload: () => Promise<void>
  /** 寫入開始前呼叫：讓已經發出、還沒回來的讀取作廢，避免它用舊的清單蓋掉這次寫入的結果；回傳有沒有讀取因此作廢 */
  invalidate: () => boolean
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
  // 被作廢的讀取和「讀到了但沒套用」一樣：寫入失敗、不會另外重新讀取時要補讀（見 catchUpProjects）
  if (current?.invalidate()) skipped = true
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
    denied.projects = false
    denied.archived = false
    setArchivedStatus('ready')
    setUnconfirmedCreate(false)
  }
  owner = userId
}

/** 目前登入者的編號（每換一次人加一），給「晚一點再做」的動作確認還是不是同一位 */
export function projectsSession(): number {
  return session
}

/**
 * 已封存清單的讀取狀態，只有歷史專案頁看：未封存的專案讀到了就能用，不受已封存的清單影響。
 * loading：管理員的第一次讀取還沒回來；error：從未讀到過；denied：後端說沒有權限。示範模式與非管理員一律是 ready。
 */
export type ArchivedStatus = 'ready' | 'loading' | 'error' | 'denied'
let archivedStatus: ArchivedStatus = 'ready'
const archivedListeners = new Set<() => void>()

export function setArchivedStatus(next: ArchivedStatus) {
  if (archivedStatus === next) return
  archivedStatus = next
  archivedListeners.forEach((listener) => listener())
}

export const getArchivedStatus = (): ArchivedStatus => archivedStatus

export function subscribeArchivedStatus(listener: () => void) {
  archivedListeners.add(listener)
  return () => {
    archivedListeners.delete(listener)
  }
}

/**
 * 後端說沒有權限（403）之後的限制，和讀取狀態（讀取中、載入失敗）分開記：
 * 重新讀取開始或失敗都不解除，要等那一份清單再讀成功才解除。期間寫入的結果與另一份清單都不能把專案放回 store。
 * projects：未封存的清單，整個模組都不能用；archived：已封存的清單，只影響已封存的專案。
 */
export type DeniedList = 'projects' | 'archived'
const denied: Record<DeniedList, boolean> = { projects: false, archived: false }
/**
 * 兩份清單各自收到幾次 403：寫入送出時記下，回來時不一樣，就是等待期間那一份清單的權限被收回過。
 * 分開記：只有已封存的清單回 403 時，未封存專案的寫入（邀請成員、改名稱與日期）照常套用。
 */
const denials: Record<DeniedList, number> = { projects: 0, archived: 0 }

export function denyProjects(list: DeniedList) {
  denied[list] = true
  denials[list] += 1
}

export function allowProjects(list: DeniedList) {
  denied[list] = false
}

export const areProjectsDenied = (list: DeniedList): boolean => denied[list]

export const projectDenials = (list: DeniedList): number => denials[list]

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

/**
 * 把未封存與已封存兩份清單合成一份，同一個專案只留一筆：兩份清單不是同一刻讀的，
 * 中間被別人封存或復原的專案會兩邊都有。fresh 是這次讀到的是哪一份：
 * 兩份都是（both）就留更新時間比較晚的那一筆，一樣時留未封存的；只有一份是，就以這次讀到的那一份為準。
 */
export function mergeLists(active: readonly Project[], archived: readonly Project[], fresh: 'both' | 'active' | 'archived'): Project[] {
  const activeById = new Map(active.map((project) => [project.id, project]))
  const dropped = new Set<string>()
  const history = archived.filter((project) => {
    const other = activeById.get(project.id)
    if (!other) return true
    if (fresh === 'active' || (fresh === 'both' && project.updatedAt <= other.updatedAt)) return false
    dropped.add(project.id)
    return true
  })
  return [...active.filter((project) => !dropped.has(project.id)), ...history]
}

/**
 * 建立專案的請求送出之後才被取消：後端可能照樣建好了，專案工作台要提醒使用者先確認，免得重複新增。
 * 使用者按「知道了」或登入者換人時清掉。
 */
let unconfirmedCreate = false
const unconfirmedListeners = new Set<() => void>()

export function setUnconfirmedCreate(next: boolean) {
  if (unconfirmedCreate === next) return
  unconfirmedCreate = next
  unconfirmedListeners.forEach((listener) => listener())
}

export const hasUnconfirmedCreate = (): boolean => unconfirmedCreate

export function subscribeUnconfirmedCreate(listener: () => void) {
  unconfirmedListeners.add(listener)
  return () => {
    unconfirmedListeners.delete(listener)
  }
}
