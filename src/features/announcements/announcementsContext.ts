import { createContext, useContext } from 'react'
import type { Announcement } from './types'
import type { AnnouncementFormErrors, AnnouncementFormValues } from './validation'

/** 寫入時欄位檢查沒通過（例如部門權限、時間已過） */
export type InvalidResult = { ok: false; reason: 'invalid'; errors: AnnouncementFormErrors }

/** 寫入還在排隊時使用者已離開表單（放棄變更、關閉頁籤），這次寫入取消，資料不變 */
export type CancelledResult = { ok: false; reason: 'cancelled' }

export type CreateResult =
  | { ok: true; created: Announcement }
  | InvalidResult
  | CancelledResult
  /** 重新發布的來源公告已不存在，或目前使用者已看不到它 */
  | { ok: false; reason: 'unavailable' }

export type UpdateResult =
  | { ok: true }
  | InvalidResult
  | CancelledResult
  /** 公告已發布，草稿改到標題、範圍、部門、發布時間或置頂 */
  | { ok: false; reason: 'locked_fields_changed' }
  /** 公告已不存在或目前使用者無法管理 */
  | { ok: false; reason: 'unavailable' }
  /** 公告已下架（到期或被提前下架），不能再修改 */
  | { ok: false; reason: 'expired' }

/** 提前下架、刪除的結果；失敗時資料不變 */
export type ManageResult =
  | { ok: true }
  /** 公告已不存在或目前使用者無法管理 */
  | { ok: false; reason: 'unavailable' }
  /** 公告已下架（到期或被提前下架）；保留原本的下架時間 */
  | { ok: false; reason: 'expired' }

/**
 * signal：寫入還在排隊時使用者已離開表單（放棄變更、關閉頁籤），abort 後這次寫入不會執行，回傳 cancelled。
 */
/** 寫入的操作都是非同步：跨分頁排隊完成「讀取 → 套用 → 寫回」後才回傳結果（之後串 API 也是非同步） */
export interface AnnouncementsContextValue {
  /** 目前時間，每 30 秒更新一次；畫面判斷狀態都用這個值 */
  now: Date
  /** 全部公告（含已下架）；畫面再依角色與篩選取用 */
  announcements: Announcement[]
  getAnnouncement: (id: string) => Announcement | undefined
  /**
   * 新增或重新發布：寫入前用當下時間與目前使用者的權限再檢查一次，成功才回傳新公告。
   * sourceId 是重新發布的來源公告：寫入前確認目前使用者仍看得到這則歷史公告，否則回傳 unavailable。
   */
  createAnnouncement: (
    values: AnnouncementFormValues,
    mode: 'create' | 'republish',
    options?: { signal?: AbortSignal; sourceId?: string },
  ) => Promise<CreateResult>
  /**
   * 編輯：寫入前用最新公告與當下時間判斷狀態。
   * 公告已下架時回傳 expired，舊草稿不能讓它重新上線。
   * 公告已發布、且草稿改到鎖定欄位時回傳 locked_fields_changed；onlyUnlocked 為 true 時只套用內文與下架時間。
   * base 是表單根據的原始值：只套用表單實際改過的欄位，其餘沿用最新公告，其他分頁已存的欄位不會被舊表單蓋回。
   */
  updateAnnouncement: (
    id: string,
    values: AnnouncementFormValues,
    options?: { onlyUnlocked?: boolean; base?: AnnouncementFormValues; signal?: AbortSignal },
  ) => Promise<UpdateResult>
  /** 提前下架：寫入前用當下的使用者（排隊期間切換身分時用切換後的）與最新公告重查管理權限與狀態，成功才回傳 ok */
  unpublishAnnouncement: (id: string) => Promise<ManageResult>
  /** 刪除：寫入前用當下的使用者與最新公告重查管理權限與狀態，成功才回傳 ok */
  deleteAnnouncement: (id: string) => Promise<ManageResult>
  /** 資料載入失敗（目前 mock 固定為 false） */
  loadFailed: boolean
  /** 重新載入：開關仍開著就仍失敗 */
  reload: () => void
}

export const AnnouncementsContext = createContext<AnnouncementsContextValue | null>(null)

export function useAnnouncements(): AnnouncementsContextValue {
  const value = useContext(AnnouncementsContext)
  if (!value) throw new Error('useAnnouncements 必須在 <AnnouncementsProvider> 裡使用')
  return value
}
