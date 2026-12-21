import { useLocation } from 'react-router'
import { navItems } from '../config/navItems'
import { getTabAccent } from '../lib/navigation'
import { getPageTitle } from '../lib/pageTitle'
import { FolderTab } from './topBar/FolderTab'
import { useTopBarTabsContext } from './topBar/topBarTabsContext'

/**
 * 內容區上方的頂部列：功能模組有提供頁籤時顯示模組頁籤，
 * 否則顯示一個目前頁面名稱的資料夾頁籤。選中頁籤的頂端色條依網址所屬的側欄群組決定。
 */
export function TopBar() {
  const { pathname } = useLocation()
  const { tabs } = useTopBarTabsContext()
  const accent = getTabAccent(navItems, pathname)

  return (
    <header className="@container/topbar flex min-h-16 shrink-0 items-end border-b border-line bg-white">
      <div className="flex min-w-0 flex-wrap items-end" role="tablist">
        {tabs ? (
          tabs.map((tab) => (
            <FolderTab
              key={tab.id}
              label={tab.label}
              selected={tab.selected}
              onSelect={tab.onSelect}
              onClose={tab.onClose}
              accent={accent}
            />
          ))
        ) : (
          <FolderTab label={getPageTitle(pathname)} selected accent={accent} />
        )}
      </div>
    </header>
  )
}
