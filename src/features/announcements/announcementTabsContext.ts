import { createContext, useContext } from 'react'
import type { TabDraft, TabId } from './tabs'
import type { AnnouncementFormValues } from './validation'

export interface AnnouncementTabsContextValue {
  /** 取得頁籤保存的草稿 */
  getDraft: (id: TabId) => TabDraft | undefined
  /** 保存頁籤的草稿與是否有變更 */
  saveDraft: (id: TabId, draft: TabDraft | undefined, dirty: boolean) => void
  /** 原始值被其他分頁改過後，把換好的編輯草稿存回頁籤；頁籤已關閉或已離開編輯模式時不動 */
  rebaseDraft: (id: TabId, values: AnnouncementFormValues, dirty: boolean, base: AnnouncementFormValues) => void
  /**
   * 登記頁籤裡還在排隊的寫入：頁籤關閉（含確認「放棄變更？」）的當下會同步取消它，
   * 不必等表單卸載，放棄的內容才不會在這段空檔被寫入。
   */
  trackWrite: (id: TabId, controller: AbortController) => void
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
