import { useMemo, useState } from 'react'
import { Outlet } from 'react-router'
import { featureModules } from '../app/featureModules'
import { DevRoleSwitcher } from '../components/DevRoleSwitcher'
import { isApiEnabled } from '../lib/api/client'
import { TopBar } from '../components/TopBar'
import { TopBarTabsContext, type TopBarTab } from '../components/topBar/topBarTabsContext'
import { ExpandSidebarButton } from '../components/sidebar/ExpandSidebarButton'
import { Sidebar } from '../components/sidebar/Sidebar'
import { readLocalPreference, writeLocalPreference } from '../lib/localPreferences'

const STORAGE_KEY = 'eip.sidebarCollapsed'

/**
 * 全站共用版面：最上方為各模組的橫幅（Banner），下方左側為導覽列（可收合），右側為頂部列與目前路由的頁面。
 * 模組透過 useTopBarTabs 提供頂部列頁籤、透過 module.tsx 提供 Banner，不需要修改這個檔案。
 */
export function AppLayout() {
  const [collapsed, setCollapsed] = useState(() => readLocalPreference(STORAGE_KEY) === 'true')
  const [tabs, setTabs] = useState<TopBarTab[] | null>(null)
  const topBarTabs = useMemo(() => ({ tabs, setTabs }), [tabs])

  const setAndStore = (next: boolean) => {
    writeLocalPreference(STORAGE_KEY, String(next))
    setCollapsed(next)
  }

  return (
    <TopBarTabsContext.Provider value={topBarTabs}>
      {/* --bar-h：有橫幅（data-app-banner）時為 banner 高度，側欄的黏貼位置與高度依此調整 */}
      <div className="[--bar-h:0px] has-[[data-app-banner]]:[--bar-h:var(--spacing-banner)]">
        {featureModules.map(({ name, Banner }) => Banner && <Banner key={name} />)}
        <div className="flex min-h-[calc(100vh-var(--bar-h))] bg-white">
          {!collapsed && <Sidebar onCollapse={() => setAndStore(true)} />}
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex">
              {collapsed && <ExpandSidebarButton onExpand={() => setAndStore(false)} />}
              <div className="min-w-0 flex-1">
                <TopBar />
              </div>
            </div>
            {/* 開發環境右下角有角色切換器，底部多留空間避免擋住頁面最下方的內容 */}
            <main className={`min-w-0 flex-1 ${import.meta.env.DEV ? 'pb-16' : ''}`}>
              <Outlet />
            </main>
          </div>
          {/* 改用後端 API 登入時不能直接換成另一位 mock 使用者 */}
          {import.meta.env.DEV && !isApiEnabled() && <DevRoleSwitcher />}
        </div>
      </div>
    </TopBarTabsContext.Provider>
  )
}
