import { createContext, useContext } from 'react'
import type { TabId } from './tabs'
import type { BroadcastFormValues } from './validation'

export interface BroadcastTabsContextValue {
  /** 取得表單頁籤保存的草稿 */
  getDraft: (id: TabId) => BroadcastFormValues | undefined
  /** 取得草稿根據的原始值（編輯頁籤） */
  getDraftBase: (id: TabId) => BroadcastFormValues | undefined
  /** 保存表單頁籤的草稿與是否有變更；編輯頁籤一併保存草稿根據的原始值 */
  saveDraft: (id: TabId, draft: BroadcastFormValues, dirty: boolean, draftBase?: BroadcastFormValues) => void
  /** 原始值被其他分頁改過後，把換好的草稿存回頁籤；頁籤已關閉時不動 */
  rebaseDraft: (id: TabId, draft: BroadcastFormValues, dirty: boolean, draftBase: BroadcastFormValues) => void
  /**
   * 登記頁籤裡還在排隊的寫入：頁籤關閉（含確認「放棄變更」）的當下會同步取消它，
   * 不必等表單卸載，放棄的內容才不會在這段空檔被寫入。
   */
  trackWrite: (id: TabId, controller: AbortController) => void
  /** 開啟（或切換到）頁籤 */
  openTab: (id: TabId) => void
  /** 使用者要關閉頁籤：有變更時先跳「放棄變更」確認 */
  requestClose: (id: TabId) => void
  /** 直接關閉頁籤並回到廣播管理（完成對話框確認後使用） */
  closeTab: (id: TabId) => void
}

export const BroadcastTabsContext = createContext<BroadcastTabsContextValue | null>(null)

export function useBroadcastTabs(): BroadcastTabsContextValue {
  const value = useContext(BroadcastTabsContext)
  if (!value) throw new Error('useBroadcastTabs 必須在 <BroadcastsLayout> 裡使用')
  return value
}
