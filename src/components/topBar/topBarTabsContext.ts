import { createContext, useContext, useEffect } from 'react'

/** 功能模組提供給頂部列顯示的頁籤 */
export interface TopBarTab {
  id: string
  label: string
  selected: boolean
  onSelect: () => void
  /** 有值時頁籤顯示 ✕，按下時呼叫 */
  onClose?: () => void
}

export interface TopBarTabsContextValue {
  tabs: TopBarTab[] | null
  setTabs: (tabs: TopBarTab[] | null) => void
}

export const TopBarTabsContext = createContext<TopBarTabsContextValue | null>(null)

export function useTopBarTabsContext(): TopBarTabsContextValue {
  const value = useContext(TopBarTabsContext)
  if (!value) throw new Error('useTopBarTabsContext 必須在 AppLayout 裡使用')
  return value
}

/**
 * 功能模組在掛載期間提供頂部列頁籤，卸載時清除，頂部列回到單一功能名稱頁籤。
 * tabs 請用 useMemo 包起來，避免每次渲染都重設。
 */
export function useTopBarTabs(tabs: TopBarTab[]) {
  const { setTabs } = useTopBarTabsContext()
  useEffect(() => {
    setTabs(tabs)
  }, [tabs, setTabs])
  useEffect(() => () => setTabs(null), [setTabs])
}
