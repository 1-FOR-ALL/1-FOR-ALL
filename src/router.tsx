import { createBrowserRouter, type RouteObject } from 'react-router'
import { RequireRole } from './auth/RequireRole'
import { navItems } from './config/navItems'
import { AnnouncementBoardPage } from './features/announcements/AnnouncementBoardPage'
import { AnnouncementDetailPage } from './features/announcements/AnnouncementDetailPage'
import { AnnouncementHistoryPage } from './features/announcements/AnnouncementHistoryPage'
import { AnnouncementListPage } from './features/announcements/AnnouncementListPage'
import { AnnouncementsLayout } from './features/announcements/AnnouncementsLayout'
import { CreateAnnouncementPage } from './features/announcements/CreateAnnouncementPage'
import { BroadcastHistoryPage } from './features/broadcasts/BroadcastHistoryPage'
import { BroadcastsLayout } from './features/broadcasts/BroadcastsLayout'
import { BroadcastsManagePage } from './features/broadcasts/BroadcastsManagePage'
import { CreateBroadcastPage } from './features/broadcasts/CreateBroadcastPage'
import { EditBroadcastPage } from './features/broadcasts/EditBroadcastPage'
import { AppLayout } from './layouts/AppLayout'
import { NotFoundPage } from './pages/NotFoundPage'
import { PlaceholderPage } from './pages/PlaceholderPage'

/**
 * 路由由 navItems 產生，每個功能路由都包上 RequireRole。
 * 各功能完成後，把對應的 PlaceholderPage 換成自己的頁面元件。
 */
/** 已完成的功能：路徑 → 子路由（父路由由 RequireRole 保護，子路由沿用同一組角色） */
const builtFeatures: Record<string, Omit<RouteObject, 'path' | 'index'>> = {
  '/announcements': { element: <AnnouncementBoardPage /> },
  '/announcements/manage': {
    element: <AnnouncementsLayout />,
    // new、history 寫在 :id 前面，避免被當成公告 id
    children: [
      { index: true, element: <AnnouncementListPage /> },
      { path: 'new', element: <CreateAnnouncementPage /> },
      { path: 'history', element: <AnnouncementHistoryPage /> },
      { path: ':id', element: <AnnouncementDetailPage /> },
    ],
  },
  '/broadcasts': {
    element: <BroadcastsLayout />,
    children: [
      { index: true, element: <BroadcastsManagePage /> },
      { path: 'new', element: <CreateBroadcastPage /> },
      { path: ':id/edit', element: <EditBroadcastPage /> },
      { path: 'history', element: <BroadcastHistoryPage /> },
    ],
  },
}

const featureRoutes: RouteObject[] = navItems.map((item) => {
  const built = builtFeatures[item.path]
  if (built) {
    return {
      path: item.path.slice(1),
      element: <RequireRole roles={item.roles}>{built.element}</RequireRole>,
      children: built.children,
    } as RouteObject
  }
  const element = (
    <RequireRole roles={item.roles}>
      <PlaceholderPage title={item.label} />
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
