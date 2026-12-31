import { useEffect, useMemo, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router'
import { featureModules } from '../app/featureModules'
import { DevRoleSwitcher } from '../components/DevRoleSwitcher'
import { isApiEnabled } from '../lib/api/client'
import { TopBar } from '../components/TopBar'
import { TopBarTabsContext, type TopBarTab } from '../components/topBar/topBarTabsContext'
import { ExpandSidebarButton } from '../components/sidebar/ExpandSidebarButton'
import { Sidebar } from '../components/sidebar/Sidebar'
import { useSidebarOpen } from '../components/sidebar/useSidebarOpen'

/**
 * 全站共用版面：最上方為各模組的橫幅（Banner），下方左側為導覽列（可收合），右側為頂部列與目前路由的頁面。
 * 窄螢幕（小於 640px）時導覽列預設收合，展開時浮在內容上方、換頁後自動收合（見 useSidebarOpen）。
 * 模組透過 useTopBarTabs 提供頂部列頁籤、透過 module.tsx 提供 Banner，不需要修改這個檔案。
 */
export function AppLayout() {
  const { pathname } = useLocation()
  const sidebar = useSidebarOpen(pathname)
  const [tabs, setTabs] = useState<TopBarTab[] | null>(null)
  const topBarTabs = useMemo(() => ({ tabs, setTabs }), [tabs])

  // 浮動側欄（窄螢幕）開著時，遮罩後方的內容不能操作也不能取得焦點；關閉後把焦點還給展開鈕
  const overlayOpen = sidebar.overlay && sidebar.open
  const expandButton = useRef<HTMLButtonElement>(null)
  const wasOverlayOpen = useRef(false)
  useEffect(() => {
    if (wasOverlayOpen.current && !overlayOpen) expandButton.current?.focus()
    wasOverlayOpen.current = overlayOpen
  }, [overlayOpen])

  return (
    <TopBarTabsContext.Provider value={topBarTabs}>
      {/* --bar-h：有橫幅（data-app-banner）時為 banner 高度，側欄的黏貼位置與高度依此調整 */}
      <div className="[--bar-h:0px] has-[[data-app-banner]]:[--bar-h:var(--spacing-banner)]">
        {featureModules.map(({ name, Banner }) => Banner && <Banner key={name} />)}
        <div className="flex min-h-[calc(100vh-var(--bar-h))] bg-white">
          {sidebar.open && <Sidebar onCollapse={sidebar.collapse} overlay={sidebar.overlay} />}
          <div className="flex min-w-0 flex-1 flex-col" inert={overlayOpen}>
            <div className="flex">
              {/* 浮動模式的側欄不佔位置，展開鈕留在原位，頂部列才不會左右跳動 */}
              {(!sidebar.open || sidebar.overlay) && <ExpandSidebarButton ref={expandButton} onExpand={sidebar.expand} />}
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
