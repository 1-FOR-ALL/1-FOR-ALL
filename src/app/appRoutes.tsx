import type { ComponentType, ReactNode } from 'react'
import { Outlet, type RouteObject } from 'react-router'
import { RequireAuth } from '../auth/RequireAuth'
import { RequirePageAccess } from '../auth/RequirePageAccess'
import { AppLayout } from '../layouts/AppLayout'
import { FallbackSignInPage } from '../pages/FallbackSignInPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { PlaceholderPage } from '../pages/PlaceholderPage'
import { PublicPlaceholderPage } from '../pages/PublicPlaceholderPage'
import type { NavItem, PublicPage, StandalonePage } from '../types'
import { ModuleProviders } from './ModuleProviders'

export interface AppRoutesOptions {
  navItems: NavItem[]
  standalonePages: StandalonePage[]
  /** 路徑 → 模組註冊的路由（src/app/featureModules.ts 的 moduleRoutes） */
  moduleRoutes: Record<string, Pick<RouteObject, 'element' | 'children'>>
}

/**
 * 產生共用版面底下的所有路由：navItems（側欄選單）、standalonePages（不在側欄的頁面），最後是找不到頁面。
 * 每個頁面都包上 RequirePageAccess（子路由沿用同一組 roles 與 departmentRoles）；有模組註冊時套用模組的元素與子路由，沒有時顯示「建置中」。
 */
export function buildAppRoutes({ navItems, standalonePages, moduleRoutes }: AppRoutesOptions): RouteObject[] {
  const pageRoutes = [...navItems, ...standalonePages].map((page): RouteObject => {
    const registered = moduleRoutes[page.path]
    const element = (
      <RequirePageAccess roles={page.roles} departmentRoles={page.departmentRoles}>
        {registered ? registered.element : <PlaceholderPage title={page.label} />}
      </RequirePageAccess>
    )
    if (page.path === '/') return { index: true, element }
    return { path: page.path.slice(1), element, children: registered?.children }
  })
  return [...pageRoutes, { path: '*', element: <NotFoundPage /> }]
}

export interface RootRoutesOptions extends AppRoutesOptions {
  publicPages: PublicPage[]
  /** publicPages 路徑 → 模組以 publicRoutes 註冊的路由（src/app/featureModules.ts 的 modulePublicRoutes） */
  modulePublicRoutes: Record<string, Pick<RouteObject, 'element' | 'children'>>
  /** 包住需登入頁面的 Provider；預設為各模組 Provider 加側欄紅點（測試可替換） */
  Providers?: ComponentType<{ children: ReactNode }>
  /** 需登入頁面的共用版面；預設為 AppLayout（測試可替換） */
  Layout?: ComponentType
}

/**
 * 產生整個網站的路由，分成兩層：
 * - 需登入：RequireAuth（未登入導向 /login）→ 模組 Provider 與側欄紅點 → 共用版面 → buildAppRoutes 的所有頁面。
 * - 不需登入：publicPages 的每個頁面，不在共用版面裡、不包模組 Provider；有模組註冊時用模組的元素與子路由，
 *   沒有時 /login 顯示備用登入頁，其他顯示建置中頁面。
 */
export function buildRootRoutes({
  publicPages,
  modulePublicRoutes,
  Providers = ModuleProviders,
  Layout = AppLayout,
  ...appRoutesOptions
}: RootRoutesOptions): RouteObject[] {
  const signedIn: RouteObject = {
    path: '/',
    element: (
      <RequireAuth>
        <Providers>
          <Layout />
        </Providers>
      </RequireAuth>
    ),
    children: buildAppRoutes(appRoutesOptions),
  }
  const publicRoutes = publicPages.map((page): RouteObject => {
    const registered = modulePublicRoutes[page.path]
    if (registered) return { path: page.path, element: registered.element, children: registered.children }
    return { path: page.path, element: page.path === '/login' ? <FallbackSignInPage /> : <PublicPlaceholderPage title={page.label} /> }
  })
  return [signedIn, { element: <Outlet />, children: publicRoutes }]
}
