import { useMemo, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import { FILES_PATH } from './routes'
import { buildFilesTabs } from './tabs/topBarTabs'

/** 檔案管理版面：提供頂部列頁籤，子頁面以 <Outlet /> 顯示 */
export function FilesLayout() {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const onHome = pathname === FILES_PATH || pathname === `${FILES_PATH}/`

  // 上次在首頁的查詢字串（檔案區、專案、資料夾），讓「檔案管理」頁籤與關閉子頁時回到原位置
  const [homeSearch, setHomeSearch] = useState(onHome ? search : '')
  if (onHome && search !== homeSearch) setHomeSearch(search)

  const tabs = useMemo<TopBarTab[]>(
    () =>
      buildFilesTabs(pathname, homeSearch).map((tab) => ({
        id: tab.id,
        label: tab.label,
        selected: tab.selected,
        onSelect: () => navigate(tab.path),
        onClose: tab.closable ? () => navigate(FILES_PATH + homeSearch) : undefined,
      })),
    [pathname, homeSearch, navigate],
  )

  useTopBarTabs(tabs)

  return <Outlet />
}
