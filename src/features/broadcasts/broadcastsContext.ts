import { createContext, useContext } from 'react'
import type { Broadcast } from './types'
import type { BroadcastFormErrors, BroadcastFormValues } from './validation'

/**
 * 寫入還沒完成時使用者已離開表單（放棄變更、關閉頁籤），這次寫入取消。
 *
 * sent：取消時請求已經送往後端（只有後端模式會出現）。中止請求不代表後端停止執行，
 * 可能已經完成；資料層會重新讀取清單，表單還在畫面上時要提醒先查看目前的廣播。
 */
export type Cancelled = { ok: false; reason: 'cancelled'; sent?: true }
/**
 * 無法完成：連不上後端、暫時讀不到登入憑證、沒有權限、伺服器錯誤。message 是要顯示的文字。
 * 只有後端模式會出現；表單內容保留，可以直接再送一次。
 *
 * uncertain：請求可能已經送到後端（連線中斷、逾時、回應看不懂），無法確認有沒有完成。
 * message 已經包含「請先查看目前的廣播」的說明；畫面不得再說「沒有變動」。
 */
export type Failed = { ok: false; reason: 'failed'; message: string; uncertain?: true }

/** 發布（建立或重新發布）的結果 */
export type PublishOutcome =
  | { ok: true; created: Broadcast }
  /** 已有 3 則有效廣播，需選一則取代 */
  | { ok: false; reason: 'limit_reached' }
  /** 選中的取代對象已下線或被取代。slotAvailable 為 true 時已有空位，回表單直接發布；否則請重新選擇 */
  | { ok: false; reason: 'replacement_unavailable'; slotAvailable: boolean }
  /** 欄位不符規則（例如等待寫入期間結束時間已過） */
  | { ok: false; reason: 'invalid'; errors: BroadcastFormErrors }
  | Cancelled
  | Failed

/** 修改的結果 */
export type UpdateOutcome =
  /** startNotApplied：其他欄位已經儲存，但表單裡改過的開始時間因為廣播已經開始播放而沒有套用 */
  | { ok: true; startNotApplied?: true }
  /** 廣播已下線（到期、提前結束、被取代）或不存在，不能再修改 */
  | { ok: false; reason: 'not_editable' }
  /**
   * startLocked：後端回報這則廣播已經開始播放、開始時間不能再改（畫面的清單還沒更新）。
   * 清單重新讀取後開始時間欄位會鎖定、欄位錯誤跟著看不到，所以要另外在表單上說明，再按一次儲存就不會送出開始時間。
   *
   * nothingSaved：表單只改了開始時間，而廣播已經開始播放，沒有任何變更可以儲存（沒有送出請求）。
   */
  | { ok: false; reason: 'invalid'; errors: BroadcastFormErrors; startLocked?: true; nothingSaved?: true }
  | Cancelled
  | Failed

/** 提前結束的結果 */
export type EndOutcome =
  | { ok: true }
  /** 廣播已下線或不存在；原本的下線時間與原因不變 */
  | { ok: false; reason: 'already_ended' }
  | Failed

/** 要用到才讀取的清單：管理（播放中＋排程中）、歷史（已下線） */
export type WatchScope = 'manage' | 'history'
export type ListScope = 'live' | WatchScope
/**
 * 清單的讀取狀態：還沒讀到、已讀到、從未讀到而且讀取失敗、後端拒絕（沒有權限讀這份清單）。
 * forbidden 時已讀到的資料會清掉，不再顯示。
 */
export type LoadState = 'loading' | 'ready' | 'error' | 'forbidden'
/**
 * 歷史清單和搜尋框的關係：ready 表示清單就是搜尋框這個字的結果；
 * searching 表示還在等這個字的結果（清單是上一個字的，不能當成結果顯示）；error 表示這個字的搜尋失敗。
 */
export type HistorySearchState = 'ready' | 'searching' | 'error'

/**
 * 頁面與元件取得廣播資料、寫入廣播的唯一介面。資料層有兩種（見 BroadcastsProvider）：
 * 示範模式存在瀏覽器，後端模式呼叫 /api/broadcasts。寫入都是非同步，結果用上面的 Outcome 表示。
 *
 * signal：寫入還沒完成時使用者已離開表單（放棄變更、關閉頁籤），abort 後回傳 cancelled。
 */
export interface BroadcastsContextValue {
  /** 目前時間，每 30 秒更新一次；畫面判斷狀態都用這個值 */
  now: Date
  /**
   * 表單的時間能不能和這台電腦的時間比較（送出前的「不可早於現在」、時間選擇器的最早可選時間）。
   * 示範模式為 true。後端模式為 false：現在時間以後端為準、前端拿不到，是否早於現在一律由後端在寫入當下判斷。
   */
  trustLocalClock: boolean
  /** 播放中＋排程中，依開始時間排序 */
  activeBroadcasts: Broadcast[]
  /** 播放中，依開始時間排序（廣播列用） */
  liveBroadcasts: Broadcast[]
  /** 已下線、這位使用者看得到、而且符合 historyQuery 的廣播，依下線時間由新到舊 */
  historyBroadcasts: Broadcast[]
  /** 不看搜尋字時，這位使用者有沒有任何歷史廣播（分辨「還沒有歷史廣播」與「查無結果」） */
  hasHistory: boolean
  /** 歷史廣播搜尋框裡的文字 */
  historyQuery: string
  setHistoryQuery: (query: string) => void
  /** historyBroadcasts 是不是 historyQuery 的結果；示範模式一律是 ready */
  historySearch: HistorySearchState
  getBroadcast: (id: string) => Broadcast | undefined
  /** 各清單的讀取狀態；示範模式一律是 ready */
  loadState: Record<ListScope, LoadState>
  /**
   * 頁面掛載期間宣告要用管理或歷史清單，回傳取消的函式。後端模式只讀取有人宣告的清單；示範模式不做任何事。
   */
  watch: (scope: WatchScope) => () => void
  /** 重新讀取一份清單（讀取失敗後的「重試」）；示範模式不做任何事 */
  reload: (scope: ListScope) => void
  /**
   * 發布（建立或重新發布）：3 則上限與取代對象在寫入當下判斷。
   * 不帶 replaceId 為一般發布；帶 replaceId 為確認取代。成功才回傳新廣播。
   */
  publishBroadcast: (
    values: BroadcastFormValues,
    options: { mode: 'create' | 'republish'; replaceId?: string; signal?: AbortSignal },
  ) => Promise<PublishOutcome>
  /**
   * 修改：在寫入當下確認廣播仍可編輯。
   * base 是表單根據的原始值，只套用表單實際改過的欄位。
   */
  updateBroadcast: (id: string, values: BroadcastFormValues, base: BroadcastFormValues, signal?: AbortSignal) => Promise<UpdateOutcome>
  /**
   * 提前結束：在寫入當下確認廣播仍有效，已下線時保留原下線紀錄。
   * 後端模式：同一則廣播的結束請求還沒回來時再呼叫，不會再送一次，回傳的是進行中那次的結果
   */
  endBroadcast: (id: string) => Promise<EndOutcome>
  /** 結束請求已經送出、結果還沒回來的廣播（頁面用來停用那一則的「結束廣播」）；示範模式一律是空的 */
  endingIds: ReadonlySet<string>
}

export const BroadcastsContext = createContext<BroadcastsContextValue | null>(null)

export function useBroadcasts(): BroadcastsContextValue {
  const value = useContext(BroadcastsContext)
  if (!value) throw new Error('useBroadcasts 必須在 <BroadcastsProvider> 裡使用')
  return value
}
