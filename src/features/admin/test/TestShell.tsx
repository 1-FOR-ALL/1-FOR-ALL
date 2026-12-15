import { useState, type ReactNode } from 'react'
import { TopBarTabsContext, type TopBarTab } from '../../../components/topBar/topBarTabsContext'

/** 簡化的頂部列：每個頁籤一個按鈕，可關閉的頁籤加上「關閉「標籤」」按鈕 */
export function TestShell({ children }: { children: ReactNode }) {
  const [tabs, setTabs] = useState<TopBarTab[] | null>(null)
  return (
    <TopBarTabsContext.Provider value={{ tabs, setTabs }}>
      <div data-top-bar="">
        {tabs?.map((tab) => (
          <span key={tab.id}>
            <button type="button" data-top-tab="" aria-pressed={tab.selected} onClick={tab.onSelect}>
              {tab.label}
            </button>
            {tab.onClose && (
              <button type="button" aria-label={`關閉「${tab.label}」`} onClick={tab.onClose}>
                ×
              </button>
            )}
          </span>
        ))}
      </div>
      <main>{children}</main>
    </TopBarTabsContext.Provider>
  )
}
