// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildRootRoutes } from '../../../app/appRoutes'
import { modulePublicRoutes } from '../../../app/featureModules'
import type { AuthContextValue } from '../../../auth/authContext'
import { AUTH_STORAGE_KEY, AuthProvider } from '../../../auth/AuthProvider'
import { navItems, publicPages, standalonePages } from '../../../config/navItems'
import { LoginServiceProvider } from '../data/LoginServiceProvider'
import { createLoginService, type LoginService } from '../data/loginService'
import { AuthProbe } from '../test/AuthProbe'
import { memoryStorage } from '../test/memoryStorage'
import { byText, click, field, type } from '../test/mountLogin'

/*
 * 用網站實際的路由（buildRootRoutes＋各模組以 publicRoutes 註冊的路由）掛上登入模組，
 * 確認登入頁真的接上共用外框。需登入的版面以簡單的元件代替，只看路由與登入狀態。
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let auth: AuthContextValue | null = null

const captureAuth = (value: AuthContextValue) => {
  auth = value
}

function FakeLayout() {
  return (
    <div>
      <nav>側欄</nav>
      <header>頂部列</header>
      <Outlet />
    </div>
  )
}

function PassThrough({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 16, 10, 0))
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  auth = null
  document.body.innerHTML = ''
  localStorage.clear()
  vi.useRealTimers()
})

async function mountSite(path: string, options: { userId?: number; state?: unknown; service?: LoginService } = {}) {
  localStorage.clear()
  if (options.userId) localStorage.setItem(AUTH_STORAGE_KEY, String(options.userId))
  const routes = buildRootRoutes({
    navItems,
    standalonePages,
    publicPages,
    moduleRoutes: {},
    modulePublicRoutes,
    Providers: PassThrough,
    Layout: FakeLayout,
  })
  const [pathname, search = ''] = path.split('?')
  const router = createMemoryRouter(routes, { initialEntries: [{ pathname, search: search ? `?${search}` : '', state: options.state }] })
  const service = options.service ?? newService()
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () =>
    root!.render(
      <AuthProvider>
        <AuthProbe onAuth={captureAuth} />
        <LoginServiceProvider service={service}>
          <RouterProvider router={router} />
        </LoginServiceProvider>
      </AuthProvider>,
    ),
  )
  return router
}

const text = () => document.body.textContent ?? ''
const newService = () => createLoginService({ storage: memoryStorage(), createToken: () => 't1' })

describe('Login pages are registered as public pages', () => {
  // spectra-scenario: login-signin / Site route shows the module sign-in page
  // spectra-scenario: login-signin / Site route shows the module sign-in page / registered paths
  it.each([
    ['/login', '1 FOR ALL'],
    ['/forgot-password', '建立示範重設連結'],
    ['/reset-password', '連結已失效'],
  ])('%s renders the login module page outside the shared layout', async (path, expected) => {
    const router = await mountSite(path)
    expect(router.state.location.pathname).toBe(path)
    expect(auth?.userId).toBeNull()
    expect(text()).toContain(expected)
    expect(text()).not.toContain('登入功能建置中')
    expect(text()).not.toContain('建置中，敬請期待。')
    expect(text()).not.toContain('側欄')
    expect(text()).not.toContain('頂部列')
  })

  it('/login shows the 帳號 and 密碼 fields', async () => {
    await mountSite('/login')
    expect(field('帳號')).toBeTruthy()
    expect(field('密碼')).toBeTruthy()
  })

  // spectra-scenario: login-signin / Site route shows the module sign-in page / registered paths
  it.each([
    [
      '/login/change-password',
      (service: LoginService) => {
        service.signIn('user016', 'Passw0rd!', new Date())
        return { ticket: 't1' }
      },
      '請變更密碼',
    ],
    [
      '/forgot-password/sent',
      (service: LoginService) => {
        service.requestReset('xiaoming.wang@company.com', new Date())
        return { email: 'xiaoming.wang@company.com', maskedEmail: 'x***@company.com', token: 't1' }
      },
      '已建立示範信件',
    ],
    [
      '/forgot-password/mail?token=t1',
      (service: LoginService) => {
        service.requestReset('xiaoming.wang@company.com', new Date())
        return undefined
      },
      '【1 FOR ALL】重設您的密碼',
    ],
  ])('child route %s renders the module page outside the shared layout', async (path, prepare, heading) => {
    const service = newService()
    const state = prepare(service)
    const router = await mountSite(path, { service, state })
    expect(router.state.location.pathname).toBe(path.split('?')[0])
    expect(text()).toContain(heading)
    expect(text()).not.toContain('找不到頁面')
    expect(text()).not.toContain('側欄')
  })

  it.each([
    ['/login/change-password', '/login'],
    ['/forgot-password/sent', '/forgot-password'],
  ])('child route %s without its flow state goes back to %s', async (path, landing) => {
    const router = await mountSite(path)
    expect(router.state.location.pathname).toBe(landing)
    expect(text()).not.toContain('側欄')
  })
})

async function signIn(username: string, password: string) {
  await type(field('帳號'), username)
  await type(field('密碼'), password)
  await click(byText('登入'))
}

describe('Sign-in page', () => {
  // spectra-scenario: login-signin / Return to the original page
  it('Return to the original page', async () => {
    const router = await mountSite('/approvals')
    expect(router.state.location.pathname).toBe('/login')
    await signIn('user009', 'Passw0rd!')
    expect(auth?.userId).toBe(9)
    expect(router.state.location.pathname).toBe('/approvals')
    expect(text()).toContain('側欄')
  })

  // spectra-scenario: login-signin / Successful sign-in
  it('Successful sign-in goes home when there is no original page', async () => {
    const router = await mountSite('/login')
    await signIn('user009', 'Passw0rd!')
    expect(auth?.userId).toBe(9)
    expect(router.state.location.pathname).toBe('/')
  })

  // spectra-scenario: login-signin / Old session data is ignored
  it('Old session data is ignored', async () => {
    localStorage.setItem('eip.login.v1', JSON.stringify({ session: { userId: 9 } }))
    const router = createMemoryRouter(
      buildRootRoutes({
        navItems,
        standalonePages,
        publicPages,
        moduleRoutes: {},
        modulePublicRoutes,
        Providers: PassThrough,
        Layout: FakeLayout,
      }),
      { initialEntries: ['/approvals'] },
    )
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
    expect(auth?.userId).toBeNull()
    expect(router.state.location.pathname).toBe('/login')
  })
})

describe('Signed-in visitor opening the sign-in page', () => {
  // spectra-scenario: login-signin / Signed-in visitor is sent onward
  // spectra-scenario: login-signin / Signed-in visitor is sent onward / redirect targets
  it.each([
    [undefined, '/'],
    [{ from: '/files?folder=3#top' }, '/files?folder=3#top'],
    [{ from: '//evil.example' }, '/'],
  ])('state %o → %s', async (state, destination) => {
    const router = await mountSite('/login', { userId: 9, state })
    const { pathname, search, hash } = router.state.location
    expect(pathname + search + hash).toBe(destination)
    expect(() => field('帳號')).toThrow()
    expect(auth?.userId).toBe(9)
  })

  it('only /login itself redirects; forgot and reset pages stay reachable', async () => {
    const forgot = await mountSite('/forgot-password', { userId: 9 })
    expect(forgot.state.location.pathname).toBe('/forgot-password')
    expect(text()).toContain('建立示範重設連結')
  })
})
