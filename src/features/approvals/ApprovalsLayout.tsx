import { useMemo } from 'react'
import { Outlet, useNavigate } from 'react-router'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import { navItems } from '../../config/navItems'
import { APPROVALS_PATH } from './routes'
import { useApprovals } from './store/hooks'
import { buildTopBarTabs } from './tabs/topBarTabs'
import { useOpenTabs } from './tabs/useOpenTabs'

const MODULE_LABEL = navItems.find((item) => item.path === APPROVALS_PATH)?.label ?? '文件簽核'

/**
 * 文件簽核的模組版面：記錄已開的子頁面頁籤，交給 useTopBarTabs 顯示在頂部列。
 * 最左邊是模組首頁頁籤（不可關閉），後面是已開的子頁面頁籤（可關閉，申請相關頁以申請編號為標題）。
 * 頁面本身由 <Outlet /> 裡的 ApprovalTabsOutlet 顯示。
 */
export function ApprovalsLayout() {
  const navigate = useNavigate()
  const requests = useApprovals()
  const { tabs, activeKey, close } = useOpenTabs()

  const topBarTabs = useMemo<TopBarTab[]>(() => {
    const findRequest = (id: string) => requests.find((request) => request.id === id)
    return buildTopBarTabs(MODULE_LABEL, tabs, activeKey, findRequest).map((tab) => ({
      id: tab.id,
      label: tab.label,
      selected: tab.selected,
      onSelect: () => navigate(tab.path),
      onClose: tab.closable ? () => close(tab.id) : undefined,
    }))
  }, [tabs, activeKey, requests, navigate, close])

  useTopBarTabs(topBarTabs)

  return <Outlet />
}
