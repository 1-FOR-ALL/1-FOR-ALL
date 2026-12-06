import { useMemo } from 'react'
import { Outlet, useNavigate } from 'react-router'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import { useFileItems } from './store/hooks'
import { buildFilesTabs } from './tabs/topBarTabs'
import { useFilesTabs } from './tabs/useFilesTabs'

/**
 * 檔案管理版面：記錄已開的子頁頁籤（sessionStorage），交給 useTopBarTabs 顯示在頂部列。
 * 頁面本身由 <Outlet /> 裡的 FilesTabsOutlet 顯示。
 */
export function FilesLayout() {
  const navigate = useNavigate()
  const items = useFileItems()
  const { home, tabs, activeKey, close } = useFilesTabs({ track: true })

  const topBarTabs = useMemo<TopBarTab[]>(
    () =>
      buildFilesTabs({ home, tabs }, activeKey, items).map((tab) => ({
        id: tab.id,
        label: tab.label,
        selected: tab.selected,
        onSelect: () => navigate(tab.path),
        onClose: tab.closable ? () => close(tab.id) : undefined,
      })),
    [home, tabs, activeKey, items, navigate, close],
  )

  useTopBarTabs(topBarTabs)

  return <Outlet />
}
