/**
 * 廣播資料型別。欄位名稱和後端 broadcasts 資料表相同，後端回傳的資料只需要轉 id 與 created_by 的型別（見 api.ts）。
 * 時間一律為 ISO 8601 字串。
 */
export type BroadcastStatus = 'scheduled' | 'live' | 'ended'

/** 下線原因：到期、提前結束、被取代 */
export type EndReason = 'expired' | 'ended_early' | 'replaced'

export interface Broadcast {
  id: string
  message: string
  button_text: string | null
  link_url: string | null
  start_at: string
  end_at: string
  /**
   * 寫入時同步更新（後端模式是後端讀取當下的狀態）；畫面一律以 getBroadcastStatus 的結果為準：
   * 示範模式依時間計算（只有這裡已經是 live 時直接視為已開始），後端模式直接採用這個值
   */
  status: BroadcastStatus
  /**
   * status 是後端用它的時間判斷的（後端模式的資料才有）：getBroadcastStatus 直接採用，
   * 不再用這台電腦的時間推算，電腦時間不準時廣播才不會提前或延後下線
   */
  status_from_server?: true
  ended_at: string | null
  end_reason: EndReason | null
  /** 建立者的使用者 id（示範模式是 mock 使用者，後端模式是員工編號） */
  created_by: number
  /** 建立者姓名：後端回傳時才有；沒有時以 created_by 查 mock 使用者 */
  created_by_name?: string
  created_at: string
  updated_at: string
}

export const statusLabels: Record<BroadcastStatus, string> = {
  scheduled: '排程中',
  live: '播放中',
  ended: '已下線',
}

export const endReasonLabels: Record<EndReason, string> = {
  expired: '到期',
  ended_early: '提前結束',
  replaced: '被取代',
}

/** 同時進行中（播放中＋排程中）的廣播上限 */
export const MAX_ACTIVE_BROADCASTS = 3
