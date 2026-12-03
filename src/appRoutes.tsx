import type { RouteObject } from 'react-router'
import { RequireRole } from './auth/RequireRole'
import { navItems } from './config/navItems'
import { ApprovalTabsOutlet } from './features/approvals/ApprovalTabsOutlet'
import { APPROVALS_PATH } from './features/approvals/routes'
import { AppLayout } from './layouts/AppLayout'
import { NotFoundPage } from './pages/NotFoundPage'
import { PlaceholderPage } from './pages/PlaceholderPage'

/**
 * 路由由 navItems 產生，每個功能路由都包上 RequireRole。
 * 各功能完成後，把對應的 PlaceholderPage 換成自己的頁面元件。
 * 文件簽核有子頁面：以 approvals/* 交給 ApprovalTabsOutlet，它為每個已開頁籤各渲染一份子路由
 * （定義在 features/approvals/approvalRoutes.tsx），切換頁籤時頁面內容保留。
 */
const featureRoutes: RouteObject[] = navItems.map((item) => {
  if (item.path === APPROVALS_PATH) {
    return {
      path: `${item.path.slice(1)}/*`,
      element: (
        <RequireRole roles={item.roles}>
          <ApprovalTabsOutlet />
        </RequireRole>
      ),
    }
  }
  const element = (
    <RequireRole roles={item.roles}>
      <PlaceholderPage title={item.label} />
    </RequireRole>
  )
  return item.path === '/' ? { index: true, element } : { path: item.path.slice(1), element }
})

/** 全站路由表；src/router.tsx 用它建立瀏覽器路由，測試可用 memory router 掛載 */
export const appRoutes: RouteObject[] = [
  {
    path: '/',
    element: <AppLayout />,
    children: [
      ...featureRoutes,
      // 帳號資訊：由個人區的設定按鈕進入，不在側欄選單中，所有角色都能進入
      { path: 'account', element: <PlaceholderPage title="帳號資訊" /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]
