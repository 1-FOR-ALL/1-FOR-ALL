import { useState } from 'react'
import { Outlet } from 'react-router'
import { DevRoleSwitcher } from '../components/DevRoleSwitcher'
import { TopBar } from '../components/TopBar'
import { ExpandSidebarButton } from '../components/sidebar/ExpandSidebarButton'
import { Sidebar } from '../components/sidebar/Sidebar'

const STORAGE_KEY = 'eip.sidebarCollapsed'

/** 全站共用版面：左側導覽列（可收合），右側為頂部列與目前路由的頁面 */
export function AppLayout() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(STORAGE_KEY) === 'true')

  const setAndStore = (next: boolean) => {
    localStorage.setItem(STORAGE_KEY, String(next))
    setCollapsed(next)
  }

  return (
    <div className="flex min-h-screen bg-white">
      {!collapsed && <Sidebar onCollapse={() => setAndStore(true)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex">
          {collapsed && <ExpandSidebarButton onExpand={() => setAndStore(false)} />}
          <div className="min-w-0 flex-1">
            <TopBar />
          </div>
        </div>
        {/* 開發模式下右下角有角色切換器：底部留白，讓頁面最下方的按鈕能捲到它上方 */}
        <main className={`min-w-0 flex-1 ${import.meta.env.DEV ? 'pb-20' : ''}`}>
          <Outlet />
        </main>
      </div>
      {import.meta.env.DEV && <DevRoleSwitcher />}
    </div>
  )
}
