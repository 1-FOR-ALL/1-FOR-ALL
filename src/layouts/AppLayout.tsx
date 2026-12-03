import { useState } from 'react'
import { Outlet, useMatch } from 'react-router'
import { DevRoleSwitcher } from '../components/DevRoleSwitcher'
import { TopBar } from '../components/TopBar'
import { ExpandSidebarButton } from '../components/sidebar/ExpandSidebarButton'
import { Sidebar } from '../components/sidebar/Sidebar'

const STORAGE_KEY = 'eip.sidebarCollapsed'

/** 全站共用版面：左側導覽列（可收合），右側為頂部列與目前路由的頁面 */
export function AppLayout() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(STORAGE_KEY) === 'true')
  const calendarRoute = useMatch('/calendar')

  const setAndStore = (next: boolean) => {
    localStorage.setItem(STORAGE_KEY, String(next))
    setCollapsed(next)
  }

  return (
    <div className="eip-layout flex min-h-screen bg-white">
      {!collapsed && <Sidebar onCollapse={() => setAndStore(true)} />}
      <div className="eip-content relative flex min-w-0 flex-1 flex-col">
        {calendarRoute ? (collapsed && <div className="absolute start-0 top-0 z-10">
          <ExpandSidebarButton onExpand={() => setAndStore(false)} />
        </div>) : <div className="flex">
          {collapsed && <ExpandSidebarButton onExpand={() => setAndStore(false)} />}
          <div className="min-w-0 flex-1">
            <TopBar />
          </div>
        </div>}
        <main className={calendarRoute && collapsed ? 'calendar-sidebar-collapsed min-w-0 flex-1' : 'min-w-0 flex-1'}>
          <Outlet />
        </main>
      </div>
      {import.meta.env.DEV && <DevRoleSwitcher />}
    </div>
  )
}
