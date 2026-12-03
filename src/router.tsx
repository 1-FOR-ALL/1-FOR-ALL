import { createBrowserRouter, type RouteObject } from 'react-router'
import { CalendarPage } from './CalendarPage'
import { RequireRole } from './auth/RequireRole'
import { navItems } from './config/navItems'
import { AppLayout } from './layouts/AppLayout'
import { NotFoundPage } from './pages/NotFoundPage'
import { PlaceholderPage } from './pages/PlaceholderPage'

/**
 * 路由由 navItems 產生，每個功能路由都包上 RequireRole。
 * 各功能完成後，把對應的 PlaceholderPage 換成自己的頁面元件。
 */
const featureRoutes: RouteObject[] = navItems.map((item) => {
  const element = (
    <RequireRole roles={item.roles}>
      {item.path === '/calendar' ? <CalendarPage /> : <PlaceholderPage title={item.label} />}
    </RequireRole>
  )
  return item.path === '/' ? { index: true, element } : { path: item.path.slice(1), element }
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
