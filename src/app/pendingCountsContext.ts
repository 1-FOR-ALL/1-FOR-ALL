import { createContext } from 'react'

export interface PendingCountsContextValue {
  /** 模組名稱 → 該模組回報、已過濾成本模組路徑的「路徑 → 數量」 */
  moduleCounts: Record<string, Record<string, number>>
  /** 回報元件用：更新某模組的數量；傳 null 表示移除（元件卸載） */
  report: (moduleName: string, counts: Record<string, number> | null) => void
}

/** 側欄紅點的模組回報數量；沒有 Provider 時視為沒有任何模組回報 */
export const PendingCountsContext = createContext<PendingCountsContextValue>({
  moduleCounts: {},
  report: () => {},
})
