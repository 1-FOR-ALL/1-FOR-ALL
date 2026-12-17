// @vitest-environment happy-dom
import { renderToString } from 'react-dom/server'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { CurrentUserContext } from '../auth/currentUserContext'
import { navItems, standalonePages } from '../config/navItems'
import { mockUsers } from '../mocks/users'
import type { StandalonePage } from '../types'
import { buildAppRoutes, type AppRoutesOptions } from './appRoutes'
import { act, useEffect, useState, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach } from 'vitest'
import { useAuth, type AuthContextValue } from '../auth/authContext'
import { AUTH_STORAGE_KEY, AuthProvider } from '../auth/AuthProvider'
import { useCurrentUser } from '../auth/currentUserContext'
import { SidebarNav } from '../components/sidebar/SidebarNav'
import { publicPages } from '../config/navItems'
import { safeRedirectTarget } from '../auth/signInRedirect'
import { buildRootRoutes, type RootRoutesOptions } from './appRoutes'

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

/* ---------- buildRootRoutes：需登入與不需登入兩層 ---------- */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let providerMounts = 0
let auth: AuthContextValue | null = null

function AuthProbe({ onAuth }: { onAuth: (value: AuthContextValue) => void }) {
  onAuth(useAuth())
  return null
}
const captureAuth = (value: AuthContextValue) => {
  auth = value
}

/** 代替模組 Provider：計算掛載次數，並保存一個記憶體中的計數 */
function FakeProviders({ children }: { children: ReactNode }) {
  const [clicks, setClicks] = useState(0)
  useEffect(() => {
    providerMounts += 1
  }, [])
  return (
    <div data-fake-provider>
      <button onClick={() => setClicks((value) => value + 1)}>模組狀態 {clicks}</button>
      {children}
    </div>
  )
}

function FakeLayout() {
  const { currentUser } = useCurrentUser()
  return (
    <div>
      <nav>側欄</nav>
      <p>目前使用者 {currentUser.id}</p>
      <Outlet />
    </div>
  )
}

async function mountRoot(path: string, options: { userId?: number; modulePublicRoutes?: RootRoutesOptions['modulePublicRoutes'] } = {}) {
  localStorage.clear()
  if (options.userId) localStorage.setItem(AUTH_STORAGE_KEY, String(options.userId))
  const routes = buildRootRoutes({
    navItems,
    standalonePages,
    publicPages,
    moduleRoutes: {},
    modulePublicRoutes: options.modulePublicRoutes ?? {},
    Providers: FakeProviders,
    Layout: FakeLayout,
  })
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () =>
    root!.render(
      <AuthProvider>
        <AuthProbe onAuth={captureAuth} />
        <RouterProvider router={router} />
      </AuthProvider>,
    ),
  )
  return router
}

const text = () => (document.body.textContent ?? '').replace(/\s+/g, ' ')

async function click(element: Element) {
  await act(async () => (element as HTMLElement).click())
}

/** 在備用登入頁的使用者下拉選指定的人 */
async function chooseUser(label: string) {
  await click(document.querySelector('[aria-haspopup="listbox"]')!)
  const option = [...document.querySelectorAll('[role="option"]')].find((item) => item.textContent?.includes(label))!
  await click(option)
}

const signInButton = () => [...document.querySelectorAll('button')].find((button) => button.textContent === '登入')!

describe('Root routes split pages into signed-in and public layers', () => {
  beforeEach(() => {
    providerMounts = 0
  })

  afterEach(() => {
    act(() => root?.unmount())
    root = null
    auth = null
    document.body.innerHTML = ''
  })

  it('已登入的員工開 /files 看到共用版面裡的檔案管理', async () => {
    const router = await mountRoot('/files', { userId: EMPLOYEE_ID })
    expect(router.state.location.pathname).toBe('/files')
    expect(text()).toContain('側欄')
    expect(text()).toContain('檔案管理')
  })

  it('不需登入頁不掛模組 Provider', async () => {
    await mountRoot('/login')
    expect(document.querySelector('[data-fake-provider]')).toBeNull()
    expect(providerMounts).toBe(0)
  })

  it('換使用者時模組 Provider 不重建，記憶體中的狀態保留', async () => {
    await mountRoot('/files', { userId: 1 })
    await click([...document.querySelectorAll('button')].find((button) => button.textContent?.startsWith('模組狀態'))!)
    expect(text()).toContain('模組狀態 1')

    await act(async () => auth!.signIn(3))
    expect(text()).toContain('目前使用者 3')
    expect(text()).toContain('模組狀態 1')
    expect(providerMounts).toBe(1)
  })

  it('從備用登入頁登入後回到原本要去的頁面', async () => {
    const router = await mountRoot('/approvals')
    expect(router.state.location.pathname).toBe('/login')
    expect(text()).toContain('登入功能建置中')
    expect(text()).not.toContain('側欄')

    await chooseUser('李美玲')
    await click(signInButton())

    expect(auth!.userId).toBe(2)
    expect(router.state.location.pathname).toBe('/approvals')
    expect(router.state.historyAction).toBe('REPLACE')
    expect(text()).toContain('目前使用者 2')
  })

  it('直接開 /login 登入後回首頁，預設為第一位使用者', async () => {
    const router = await mountRoot('/login')
    await click(signInButton())
    expect(auth!.userId).toBe(mockUsers[0].id)
    expect(router.state.location.pathname).toBe('/')
  })

  it('模組註冊 /login 時用模組的頁面與子路由，不顯示備用登入頁', async () => {
    const modulePublicRoutes = {
      '/login': {
        element: (
          <div>
            模組登入頁
            <Outlet />
          </div>
        ),
        children: [{ path: 'change-password', element: <p>強制改密碼</p> }],
      },
    }
    await mountRoot('/login/change-password', { modulePublicRoutes })
    expect(text()).toContain('模組登入頁')
    expect(text()).toContain('強制改密碼')
    expect(text()).not.toContain('登入功能建置中')
    expect(text()).not.toContain('側欄')
  })

  it('已登入的人開不需登入頁面不會被導走', async () => {
    const router = await mountRoot('/forgot-password', { userId: EMPLOYEE_ID })
    expect(router.state.location.pathname).toBe('/forgot-password')
    expect(text()).toContain('建置中，敬請期待。')
    expect(text()).not.toContain('側欄')
  })

  it('沒有模組註冊的 /forgot-password 顯示建置中與登入連結', async () => {
    await mountRoot('/forgot-password')
    expect(text()).toContain('忘記密碼')
    expect(text()).toContain('建置中，敬請期待。')
    expect(document.querySelector('a[href="/login"]')).not.toBeNull()
    expect(text()).not.toContain('側欄')
  })
})

describe('safeRedirectTarget', () => {
  it.each([
    [{ from: '/approvals?tab=2#x' }, '/approvals?tab=2#x'],
    [{ from: '//evil.example' }, '/'],
    [{ from: 'https://evil.example' }, '/'],
    [{ from: 42 }, '/'],
    [null, '/'],
    [undefined, '/'],
  ])('%j → %s', (state, expected) => {
    expect(safeRedirectTarget(state)).toBe(expected)
  })
})

describe('Shared public page list', () => {
  it('側欄不顯示 publicPages 的頁面', () => {
    const admin = mockUsers.find((user) => user.role === 'admin')!
    const html = renderToString(
      <CurrentUserContext.Provider value={{ currentUser: admin, setCurrentUserId: () => {} }}>
        <RouterProvider router={createMemoryRouter([{ path: '*', element: <SidebarNav /> }], { initialEntries: ['/'] })} />
      </CurrentUserContext.Provider>,
    )
    expect(html).toContain('href="/files"')
    for (const page of publicPages) {
      expect(html).not.toContain(`href="${page.path}"`)
    }
  })
})
