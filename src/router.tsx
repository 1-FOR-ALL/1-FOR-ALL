import { createBrowserRouter } from 'react-router'
import { buildRootRoutes } from './app/appRoutes'
import { modulePublicRoutes, moduleRoutes } from './app/featureModules'
import { navItems, publicPages, standalonePages } from './config/navItems'

/**
 * 路由分成需登入與不需登入兩層，產生方式見 src/app/appRoutes.tsx 的 buildRootRoutes：
 * - 需登入：navItems（側欄選單）與 standalonePages（不在側欄的頁面，例如帳號資訊），包在共用版面裡，
 *   每個功能路由都包上 RequirePageAccess（子路由沿用同一組 roles 與 departmentRoles）；未登入時導向 /login。
 * - 不需登入：publicPages（例如登入、忘記密碼），不在共用版面裡。
 * 功能模組在 src/features/<模組>/module.tsx 以 routes／publicRoutes 註冊自己的頁面，這裡自動套用；
 * 沒有模組註冊的項目顯示「建置中」（/login 顯示備用登入頁）。新增模組不需要修改這個檔案。
 */
export const router = createBrowserRouter(buildRootRoutes({ navItems, standalonePages, publicPages, moduleRoutes, modulePublicRoutes }))
