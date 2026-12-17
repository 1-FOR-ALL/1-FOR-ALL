import { createContext, useContext } from 'react'
import type { EndResult, PublishResult, UpdateResult } from './store'
import type { Broadcast } from './types'
import type { BroadcastFormValues } from './validation'

/**
 * 寫入的操作都是非同步：跨分頁排隊完成「讀取 → 套用 → 寫回」後才回傳結果（之後串 API 也是非同步）。
 */
/**
 * signal：寫入還在排隊時使用者已離開表單（放棄變更、關閉頁籤），abort 後這次寫入不會執行，回傳 cancelled。
 */
export interface BroadcastsContextValue {
  /** 目前時間，每 30 秒更新一次；畫面判斷狀態都用這個值 */
  now: Date
  /** 播放中＋排程中，依開始時間排序 */
  activeBroadcasts: Broadcast[]
  /** 播放中，依開始時間排序（廣播列用） */
  liveBroadcasts: Broadcast[]
  /** 已下線，依下線時間由新到舊 */
  historyBroadcasts: Broadcast[]
  getBroadcast: (id: string) => Broadcast | undefined
  /**
   * 發布（建立或重新發布）：在寫入當下用最新清單檢查 3 則上限與取代對象。
   * 不帶 replaceId 為一般發布；帶 replaceId 為確認取代。成功才回傳新廣播。
   */
  publishBroadcast: (
    values: BroadcastFormValues,
    options: { mode: 'create' | 'republish'; replaceId?: string; signal?: AbortSignal },
  ) => Promise<PublishResult>
  /**
   * 修改：在寫入當下用最新清單確認廣播仍可編輯，並用實際存入的開始時間檢查欄位。
   * base 是表單根據的原始值，只套用表單實際改過的欄位。
   */
  updateBroadcast: (id: string, values: BroadcastFormValues, base: BroadcastFormValues, signal?: AbortSignal) => Promise<UpdateResult>
  /** 提前結束：在寫入當下用最新清單確認廣播仍有效，已下線時保留原下線紀錄 */
  endBroadcast: (id: string) => Promise<EndResult>
}

export const BroadcastsContext = createContext<BroadcastsContextValue | null>(null)

export function useBroadcasts(): BroadcastsContextValue {
  const value = useContext(BroadcastsContext)
  if (!value) throw new Error('useBroadcasts 必須在 <BroadcastsProvider> 裡使用')
  return value
}
