import type { ApprovalRequest } from '../domain/types'
import { APPROVALS_PATH } from '../routes'
import type { OpenTab } from './openTabs'
import { getTabTitle } from './tabTitles'

/** 頂部列要顯示的一個頁籤（還沒接上按鈕動作） */
export interface ApprovalTopBarTab {
  id: string
  label: string
  /** 按下頁籤要去的路徑 */
  path: string
  selected: boolean
  /** 模組首頁頁籤不可關閉，子頁面頁籤可關閉 */
  closable: boolean
}

/**
 * 頂部列頁籤清單：最左邊是模組首頁頁籤，後面依開啟順序列出子頁面頁籤；
 * activeKey 為 null 時選中模組首頁。
 */
export function buildTopBarTabs(
  moduleLabel: string,
  tabs: OpenTab[],
  activeKey: string | null,
  findRequest: (id: string) => ApprovalRequest | undefined,
): ApprovalTopBarTab[] {
  return [
    { id: APPROVALS_PATH, label: moduleLabel, path: APPROVALS_PATH, selected: activeKey === null, closable: false },
    ...tabs.map((tab) => ({
      id: tab.key,
      label: getTabTitle(tab.path, findRequest),
      path: tab.path,
      selected: tab.key === activeKey,
      closable: true,
    })),
  ]
}
