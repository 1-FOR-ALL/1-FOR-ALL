import { createContext, useContext } from 'react'
import type { TabDraft, TabId } from './tabs'

export interface AnnouncementTabsContextValue {
  /** 取得頁籤保存的草稿 */
  getDraft: (id: TabId) => TabDraft | undefined
  /** 保存頁籤的草稿與是否有變更 */
  saveDraft: (id: TabId, draft: TabDraft | undefined, dirty: boolean) => void
  /** 開啟（或切換到）頁籤 */
  openTab: (id: TabId) => void
  /** 使用者要關閉頁籤：有變更時先跳「放棄變更？」確認 */
  requestClose: (id: TabId) => void
  /** 直接關閉頁籤並回到公告管理（完成對話框確認後使用） */
  closeTab: (id: TabId) => void
}

export const AnnouncementTabsContext = createContext<AnnouncementTabsContextValue | null>(null)

export function useAnnouncementTabs(): AnnouncementTabsContextValue {
  const value = useContext(AnnouncementTabsContext)
  if (!value) throw new Error('useAnnouncementTabs 必須在 <AnnouncementsLayout> 裡使用')
  return value
}
