import { createContext, useContext } from 'react'
import type { Announcement, RegionFilter, StatusFilter } from './types'
import type { AnnouncementFormErrors, AnnouncementFormValues } from './validation'

/** 寫入時欄位檢查沒通過（例如部門權限、時間已過） */
export type InvalidResult = { ok: false; reason: 'invalid'; errors: AnnouncementFormErrors }

/**
 * 寫入還在排隊時使用者已離開表單（放棄變更、關閉頁籤），這次寫入取消，資料不變。
 * 後端模式另一種情況：結果回來時登入者已經換人，這個結果不屬於現在的登入者，一律丟棄、不顯示。
 * sent：請求已經送到後端才取消（後端模式）——後端可能已經完成，資料層會重新讀取；畫面一樣不顯示結果。
 */
export type CancelledResult = { ok: false; reason: 'cancelled'; sent?: true }

/**
 * 後端沒有完成這次寫入，或無法確認有沒有完成；message 是可以直接顯示的中文。
 * uncertain：請求可能已經送到後端（連線中斷、逾時、後端回 5xx、回應看不懂），畫面不得說「沒有變動」。
 */
export type FailedResult = { ok: false; reason: 'failed'; message: string; uncertain?: true }

export type CreateResult =
  | { ok: true; created: Announcement }
  | InvalidResult
  | CancelledResult
  | FailedResult
  /** 重新發布的來源公告已不存在，或目前使用者已看不到它 */
  | { ok: false; reason: 'unavailable' }

export type UpdateResult =
  | { ok: true }
  | InvalidResult
  | CancelledResult
  | FailedResult
  /** 公告已發布，草稿改到標題、範圍、部門、發布時間或置頂 */
  | { ok: false; reason: 'locked_fields_changed' }
  /**
   * 公告已不存在或目前使用者無法管理。cause 是後端的原因（後端模式）：
   * missing 是已不存在或看不到（404），forbidden 是還看得到、但不能管理（NOT_AUTHOR）
   */
  | { ok: false; reason: 'unavailable'; cause?: 'missing' | 'forbidden' }
  /** 公告已下架（到期或被提前下架），不能再修改 */
  | { ok: false; reason: 'expired' }

/** 提前下架、刪除的結果；失敗時資料不變（failed 且 uncertain 時無法確認）；cancelled 是結果回來時登入者已經換人，不顯示任何結果 */
export type ManageResult =
  | { ok: true }
  | CancelledResult
  | FailedResult
  /**
   * 公告已不存在或目前使用者無法管理。cause 是後端的原因（後端模式）：
   * missing 是已不存在或看不到（404），forbidden 是還看得到、但不能管理（NOT_AUTHOR）
   */
  | { ok: false; reason: 'unavailable'; cause?: 'missing' | 'forbidden' }
  /** 公告已下架（到期或被提前下架）；保留原本的下架時間 */
  | { ok: false; reason: 'expired' }

/** 清單的讀取狀態：loading 是這組條件還沒讀到；error 是這組條件從未讀到而讀取失敗 */
export type LoadState = 'loading' | 'ready' | 'error'

/** 單則公告的讀取狀態：missing 是確定不存在或目前使用者看不到（這時取不到任何內容） */
export type ItemState = 'loading' | 'ready' | 'missing' | 'error'

/** 三份清單：公告區、公告管理、歷史公告 */
export type ListScope = 'board' | 'manage' | 'history'

/** 公告管理列表的查詢條件；search 是已經按 Enter 套用的文字 */
export interface ManageQuery {
  page: number
  region: RegionFilter
  status: StatusFilter
  search: string
}

/** 歷史公告的查詢條件 */
export interface HistoryQuery {
  page: number
  region: RegionFilter
  search: string
}

export const DEFAULT_MANAGE_QUERY: ManageQuery = { page: 1, region: 'all', status: 'all', search: '' }
export const DEFAULT_HISTORY_QUERY: HistoryQuery = { page: 1, region: 'all', search: '' }

/** 目前查詢條件的一頁結果 */
export interface PageView {
  state: LoadState
  /** 這一頁的公告；state 不是 ready 時為空 */
  rows: Announcement[]
  /** 符合條件的總筆數 */
  total: number
  /** 實際的頁碼（超出範圍時夾回最後一頁） */
  page: number
  pageCount: number
  /** 不看篩選與搜尋時，目前使用者有沒有任何看得到的公告（分辨「目前沒有公告」與「查無符合的公告」） */
  hasAny: boolean
  /** state 為 error 時：後端明確拒絕（沒有權限），不是連不上；這時原本讀到的資料已經清掉 */
  denied?: boolean
  /**
   * 這一頁有公告因為較新的單則內容而移除（已不存在、改名後不符合搜尋…），而向後端重新確認清單失敗（後端模式）：
   * 筆數是扣掉移除的那幾則之後的推算，頁面要提示清單可能不是最新的，並提供重新載入
   */
  outdated?: boolean
  /**
   * 這一頁有公告因為較新的單則內容而移除，後端還沒重新確認分頁（重讀還沒回來或失敗；後端模式）：
   * pageCount 是移除前的頁數，可能已經多一頁，頁面先不顯示頁碼；重讀成功後照後端的分頁恢復
   */
  pagingPending?: boolean
}

/**
 * 公告的資料層。示範模式（LocalAnnouncementsProvider）資料存在瀏覽器；設定後端網址時（ApiAnnouncementsProvider）讀寫後端。
 * 頁面只透過這個介面取得資料，不直接看資料從哪裡來。
 * 寫入的操作都是非同步；signal abort（使用者離開表單）後這次寫入不會執行或被取消，回傳 cancelled。
 */
export interface AnnouncementsContextValue {
  /** 目前時間，每 30 秒更新一次；畫面判斷狀態都用這個值 */
  now: Date
  /**
   * 表單的時間能不能和這台電腦的時間比較（送出前的「不可早於現在」、時間選擇器的最早可選時間）。
   * 示範模式為 true。後端模式為 false：現在時間以後端為準、前端拿不到，是否早於現在一律由後端在寫入當下判斷。
   */
  trustLocalClock: boolean
  /**
   * 頁面掛載期間宣告自己在用哪一份清單，回傳取消函式。後端模式只讀取有人使用的清單，並每 30 秒重讀；
   * 沒有頁面使用時，公告管理與歷史公告的查詢條件還原成預設值。
   */
  watch: (scope: ListScope) => () => void
  /** 重新讀取某一份清單（「重新載入」按鈕） */
  reload: (scope: ListScope) => void
  /** 公告區：發給目前使用者的公告；內容頁籤與搜尋由頁面篩選 */
  board: { state: LoadState; items: Announcement[]; /** 後端明確拒絕（沒有權限）：清單已清掉 */ denied?: boolean }
  /**
   * 公告區的公告（和 board.items 相同）與是否載入失敗。
   * 首頁模組（features/home）用這兩個欄位顯示公告輪播，保留原本的名稱讓它不必修改；公告模組自己的頁面請用 board。
   */
  announcements: Announcement[]
  loadFailed: boolean
  manageQuery: ManageQuery
  manage: PageView
  /** 改公告管理的查詢條件；改區域、狀態或搜尋字而沒有指定頁碼時回到第 1 頁 */
  setManageQuery: (patch: Partial<ManageQuery>) => void
  historyQuery: HistoryQuery
  history: PageView
  setHistoryQuery: (patch: Partial<HistoryQuery>) => void
  /**
   * 宣告需要某一則公告（詳情頁、頂部列的詳情頁籤標題），回傳取消函式。
   * poll：開始使用時一律讀最新的（目前所在的詳情頁）；沒給時已經有內容就不另外讀（只需要標題的頁籤）。
   * 不論有沒有給，宣告期間都跟著每 30 秒重讀：沒有選取的詳情頁籤也要知道公告已經下架或看不到了。
   */
  watchAnnouncement: (id: string, options?: { poll?: boolean }) => () => void
  /** 最後讀到的公告內容；確定已不存在或看不到（missing）之後不再提供，畫面不能繼續顯示已經失去權限的內容 */
  getAnnouncement: (id: string) => Announcement | undefined
  announcementState: (id: string) => ItemState
  /** 重新讀取某一則公告 */
  reloadAnnouncement: (id: string) => void
  /**
   * 新增或重新發布：寫入前用當下時間與目前使用者的權限再檢查一次，成功才回傳新公告。
   * sourceId 是重新發布的來源公告（只有示範模式檢查）：目前使用者已看不到這則歷史公告時回傳 unavailable。
   */
  createAnnouncement: (
    values: AnnouncementFormValues,
    mode: 'create' | 'republish',
    options?: { signal?: AbortSignal; sourceId?: string },
  ) => Promise<CreateResult>
  /**
   * 編輯：寫入前用最新公告與當下時間判斷狀態。
   * 公告已下架時回傳 expired，舊草稿不能讓它重新上線。已不存在、看不到或不能管理時回傳 unavailable，不寫入。
   * 公告已發布、且草稿改到鎖定欄位時回傳 locked_fields_changed；onlyUnlocked 為 true 時只套用內文與下架時間
   * （不論這邊看到的狀態是不是已發布，其他欄位一律不送）。
   * base 是表單根據的原始值：只套用表單實際改過的欄位，其餘沿用最新公告，別人已存的欄位不會被舊表單蓋回。
   */
  updateAnnouncement: (
    id: string,
    values: AnnouncementFormValues,
    options?: { onlyUnlocked?: boolean; base?: AnnouncementFormValues; signal?: AbortSignal },
  ) => Promise<UpdateResult>
  /** 提前下架 */
  unpublishAnnouncement: (id: string) => Promise<ManageResult>
  /** 刪除 */
  deleteAnnouncement: (id: string) => Promise<ManageResult>
}

export const AnnouncementsContext = createContext<AnnouncementsContextValue | null>(null)

export function useAnnouncements(): AnnouncementsContextValue {
  const value = useContext(AnnouncementsContext)
  if (!value) throw new Error('useAnnouncements 必須在 <AnnouncementsProvider> 裡使用')
  return value
}
