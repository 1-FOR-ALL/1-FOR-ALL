import { createBrowserRouter } from 'react-router'
import { buildAppRoutes } from './app/appRoutes'
import { moduleRoutes } from './app/featureModules'
import { navItems, standalonePages } from './config/navItems'
import { AppLayout } from './layouts/AppLayout'

/**
 * 路由由 navItems（側欄選單）與 standalonePages（不在側欄的頁面，例如帳號資訊）產生，
 * 每個功能路由都包上 RequireRole（子路由沿用同一組角色），產生方式見 src/app/appRoutes.tsx。
 * 功能模組在 src/features/<模組>/module.tsx 註冊自己的頁面，這裡自動套用；
 * 沒有模組註冊的項目顯示「建置中」。新增模組不需要修改這個檔案。
 */
export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppLayout />,
    children: buildAppRoutes({ navItems, standalonePages, moduleRoutes }),
  },
])
