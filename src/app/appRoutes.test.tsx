import { renderToString } from 'react-dom/server'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { CurrentUserContext } from '../auth/currentUserContext'
import { navItems, standalonePages } from '../config/navItems'
import { mockUsers } from '../mocks/users'
import type { StandalonePage } from '../types'
import { buildAppRoutes, type AppRoutesOptions } from './appRoutes'

const EMPLOYEE_ID = 3

/** 以指定身分渲染 buildAppRoutes 產生的路由；用簡單的版面代替 AppLayout，只看路由本身的結果。 */
function render(path: string, options: Partial<AppRoutesOptions>, userId = EMPLOYEE_ID): string {
  const routes = [{ path: '/', element: <Outlet />, children: buildAppRoutes({ navItems, standalonePages, moduleRoutes: {}, ...options }) }]
  const currentUser = mockUsers.find((user) => user.id === userId)!
  return renderToString(
    <CurrentUserContext.Provider value={{ currentUser, setCurrentUserId: () => {} }}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
    </CurrentUserContext.Provider>,
  )
}

const accountModule = {
  '/account': {
    element: (
      <div>
        帳號模組版面
        <Outlet />
      </div>
    ),
    children: [
      { index: true, element: <p>帳號首頁</p> },
      { path: 'security', element: <p>密碼與隱私</p> },
    ],
  },
}

describe('Standalone page routes are generated and guarded', () => {
  it('模組註冊 /account 時，子路徑由模組的子路由處理', () => {
    const html = render('/account/security', { moduleRoutes: accountModule })
    expect(html).toContain('帳號模組版面')
    expect(html).toContain('密碼與隱私')
    expect(html).not.toContain('建置中')
    expect(html).not.toContain('找不到頁面')
  })

  it('沒有模組註冊 /account 時顯示建置中頁面', () => {
    const html = render('/account', {})
    expect(html).toContain('帳號資訊')
    expect(html).toContain('建置中，敬請期待。')
  })

  it('角色不在清單時顯示沒有權限', () => {
    const adminOnly: StandalonePage[] = [{ path: '/account', label: '帳號資訊', roles: ['admin'] }]
    const html = render('/account', { standalonePages: adminOnly, moduleRoutes: accountModule })
    expect(html).toContain('沒有權限')
    expect(html).not.toContain('帳號模組版面')

    expect(render('/account', { standalonePages: adminOnly, moduleRoutes: accountModule }, 1)).toContain('帳號模組版面')
  })

  it('navItems 頁面與找不到頁面維持原本行為', () => {
    expect(render('/files', {})).toContain('檔案管理')
    expect(render('/no-such-page', {})).toContain('找不到頁面')
  })
})
