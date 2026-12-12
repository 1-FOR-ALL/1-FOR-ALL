import type { RouteObject } from 'react-router'
import { RequireRole } from '../auth/RequireRole'
import { NotFoundPage } from '../pages/NotFoundPage'
import { PlaceholderPage } from '../pages/PlaceholderPage'
import type { NavItem, StandalonePage } from '../types'

export interface AppRoutesOptions {
  navItems: NavItem[]
  standalonePages: StandalonePage[]
  /** 路徑 → 模組註冊的路由（src/app/featureModules.ts 的 moduleRoutes） */
  moduleRoutes: Record<string, Pick<RouteObject, 'element' | 'children'>>
}

/**
 * 產生共用版面底下的所有路由：navItems（側欄選單）、standalonePages（不在側欄的頁面），最後是找不到頁面。
 * 每個頁面都包上 RequireRole（子路由沿用同一組角色）；有模組註冊時套用模組的元素與子路由，沒有時顯示「建置中」。
 */
export function buildAppRoutes({ navItems, standalonePages, moduleRoutes }: AppRoutesOptions): RouteObject[] {
  const pageRoutes = [...navItems, ...standalonePages].map((page): RouteObject => {
    const registered = moduleRoutes[page.path]
    const element = <RequireRole roles={page.roles}>{registered ? registered.element : <PlaceholderPage title={page.label} />}</RequireRole>
    if (page.path === '/') return { index: true, element }
    return { path: page.path.slice(1), element, children: registered?.children }
  })
  return [...pageRoutes, { path: '*', element: <NotFoundPage /> }]
}
