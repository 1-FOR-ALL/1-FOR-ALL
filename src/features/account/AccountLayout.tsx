import { useMemo } from 'react'
import { Outlet, useNavigate } from 'react-router'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import { buildAccountTabs } from './tabs/topBarTabs'
import { useAccountTabs } from './tabs/useAccountTabs'

/**
 * 帳號資訊版面：記錄已開的區段頁籤（sessionStorage），交給 useTopBarTabs 顯示在頂部列。
 * 頁面本身由 <Outlet /> 裡的 AccountTabsOutlet 顯示。
 */
export function AccountLayout() {
  const navigate = useNavigate()
  const { tabs, activeKey, close } = useAccountTabs({ track: true })

  const topBarTabs = useMemo<TopBarTab[]>(
    () =>
      buildAccountTabs({ tabs }, activeKey).map((tab) => ({
        id: tab.id,
        label: tab.label,
        selected: tab.selected,
        onSelect: () => navigate(tab.path),
        onClose: tab.closable ? () => close(tab.id as 'profile' | 'security') : undefined,
      })),
    [tabs, activeKey, navigate, close],
  )

  useTopBarTabs(topBarTabs)

  return <Outlet />
}
