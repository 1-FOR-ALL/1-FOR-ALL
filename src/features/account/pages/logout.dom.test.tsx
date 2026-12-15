// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { buildRootRoutes } from '../../../app/appRoutes'
import { moduleRoutes } from '../../../app/featureModules'
import { AUTH_STORAGE_KEY, AuthProvider } from '../../../auth/AuthProvider'
import { navItems, publicPages, standalonePages } from '../../../config/navItems'
import { createAccountStore, setAccountStore } from '../data/accountStore'
import { createAccountTabsStore, setAccountTabsStore } from '../tabs/useAccountTabs'

/*
 * 用網站實際的外框（AuthProvider＋buildRootRoutes，含需登入守衛）確認登出後的去處：
 * 登出與換頁若分開生效，守衛會先把 /account 記成原本要去的頁面，下一位登入後被帶回帳號資訊。
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
  localStorage.clear()
})

async function mountSite(path: string, userId: number) {
  localStorage.clear()
  localStorage.setItem(AUTH_STORAGE_KEY, String(userId))
  setAccountStore(createAccountStore(localStorage))
  setAccountTabsStore(createAccountTabsStore(null))
  // 不掛各模組的不需登入頁面：/login 固定是共用的備用登入頁，不受登入模組（#24）是否合併影響
  const routes = buildRootRoutes({ navItems, standalonePages, publicPages, moduleRoutes, modulePublicRoutes: {} })
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () =>
    root!.render(
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>,
    ),
  )
  return router
}

const button = (text: string) =>
  [...document.querySelectorAll('main button')].find((element) => element.textContent === text) as HTMLElement

describe('Logout signs the user out (site shell)', () => {
  // spectra-scenario: account-navigation / Click logout
  it('登出後到 /login 且不記錄 /account，下一位登入後回首頁', async () => {
    const router = await mountSite('/account', 9)
    await act(async () => button('登出').click())
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
    expect(router.state.location.pathname).toBe('/login')
    expect((router.state.location.state as { from?: unknown } | null)?.from).toBeUndefined()
    // 在共用的備用登入頁登入；登入模組的實際表單由登入模組自己的測試涵蓋
    await act(async () => button('登入').click())
    expect(router.state.location.pathname).toBe('/')
  })
})
