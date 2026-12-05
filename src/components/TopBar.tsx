import { useLocation } from 'react-router'
import { getPageTitle } from '../lib/pageTitle'
import { FolderTab } from './topBar/FolderTab'
import { useTopBarTabsContext } from './topBar/topBarTabsContext'

/**
 * 內容區上方的頂部列：功能模組有提供頁籤時顯示模組頁籤，
 * 否則顯示一個目前頁面名稱的資料夾頁籤。
 */
export function TopBar() {
  const { pathname } = useLocation()
  const { tabs } = useTopBarTabsContext()

  return (
    <header className="flex h-16 shrink-0 items-end border-b border-line bg-white">
      <div className="flex items-end" role="tablist">
        {tabs ? (
          tabs.map((tab) => (
            <FolderTab key={tab.id} label={tab.label} selected={tab.selected} onSelect={tab.onSelect} onClose={tab.onClose} />
          ))
        ) : (
          <FolderTab label={getPageTitle(pathname)} selected />
        )}
      </div>
    </header>
  )
}
