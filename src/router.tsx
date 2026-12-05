import { createBrowserRouter, type RouteObject } from 'react-router'
import { moduleRoutes } from './app/featureModules'
import { RequireRole } from './auth/RequireRole'
import { navItems } from './config/navItems'
import { AppLayout } from './layouts/AppLayout'
import { NotFoundPage } from './pages/NotFoundPage'
import { PlaceholderPage } from './pages/PlaceholderPage'

/**
 * 路由由 navItems 產生，每個功能路由都包上 RequireRole（子路由沿用同一組角色）。
 * 功能模組在 src/features/<模組>/module.tsx 註冊自己的頁面，這裡自動套用；
 * 沒有模組註冊的項目顯示「建置中」。新增模組不需要修改這個檔案。
 */
const featureRoutes: RouteObject[] = navItems.map((item) => {
  const registered = moduleRoutes[item.path]
  const element = <RequireRole roles={item.roles}>{registered ? registered.element : <PlaceholderPage title={item.label} />}</RequireRole>
  if (item.path === '/') return { index: true, element }
  return { path: item.path.slice(1), element, children: registered?.children }
})

export const router = createBrowserRouter([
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
])
