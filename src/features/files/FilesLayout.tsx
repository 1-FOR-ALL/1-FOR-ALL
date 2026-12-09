import { useMemo } from 'react'
import { Outlet, useNavigate } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import { useFileProjects } from './domain/projects'
import { buildFilesTabs } from './tabs/topBarTabs'
import { useFilesTabs } from './tabs/useFilesTabs'

/**
 * 檔案管理版面：記錄已開的子頁頁籤（sessionStorage），交給 useTopBarTabs 顯示在頂部列。
 * 頁面本身由 <Outlet /> 裡的 FilesTabsOutlet 顯示。
 */
export function FilesLayout() {
  const navigate = useNavigate()
  const { home, tabs, activeKey, close } = useFilesTabs({ track: true })
  const projects = useFileProjects(useCurrentUser().currentUser)

  const topBarTabs = useMemo<TopBarTab[]>(
    () =>
      buildFilesTabs({ home, tabs }, activeKey, projects).map((tab) => ({
        id: tab.id,
        label: tab.label,
        selected: tab.selected,
        onSelect: () => navigate(tab.path),
        onClose: tab.closable ? () => close(tab.id) : undefined,
      })),
    [home, tabs, activeKey, projects, navigate, close],
  )

  useTopBarTabs(topBarTabs)

  return <Outlet />
}
