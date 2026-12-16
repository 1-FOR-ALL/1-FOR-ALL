import { ACCOUNT_PATH, sectionLabels } from '../routes'
import type { AccountTabsState } from './openTabs'

export interface AccountTab {
  id: string
  label: string
  path: string
  selected: boolean
  closable: boolean
}

/**
 * 頂部列頁籤：最左邊是不可關閉的「帳號資訊」（回到首頁），
 * 後面依開啟順序列出可關閉的「個人資訊」「密碼與隱私」；activeKey 為 null 時選中「帳號資訊」。
 */
export function buildAccountTabs(state: Pick<AccountTabsState, 'tabs'>, activeKey: string | null): AccountTab[] {
  return [
    { id: ACCOUNT_PATH, label: '帳號資訊', path: ACCOUNT_PATH, selected: activeKey === null, closable: false },
    ...state.tabs.map((tab) => ({
      id: tab.key,
      label: sectionLabels[tab.key],
      path: tab.path,
      selected: tab.key === activeKey,
      closable: true,
    })),
  ]
}
