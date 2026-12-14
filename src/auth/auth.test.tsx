// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUTH_STORAGE_KEY, AuthProvider } from './AuthProvider'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { DevRoleSwitcher } from '../components/DevRoleSwitcher'
import { useAuth, type AuthContextValue } from './authContext'
import { useCurrentUser } from './currentUserContext'
import { RequireAuth } from './RequireAuth'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let latest: AuthContextValue | null = null

function Probe({ onAuth }: { onAuth: (value: AuthContextValue) => void }) {
  onAuth(useAuth())
  return null
}
const captureAuth = (value: AuthContextValue) => {
  latest = value
}

async function mountAuth() {
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () =>
    root!.render(
      <AuthProvider>
        <Probe onAuth={captureAuth} />
      </AuthProvider>,
    ),
  )
  return () => latest!
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  latest = null
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('Signed-in user is persisted in local storage', () => {
  it.each([
    { stored: null, legacy: '3', expected: null },
    { stored: '2', legacy: null, expected: 2 },
    { stored: '999', legacy: null, expected: null },
    { stored: 'abc', legacy: null, expected: null },
  ])('eip.auth.v1=$stored、eip.devUserId=$legacy → 登入者 $expected', async ({ stored, legacy, expected }) => {
    if (stored !== null) localStorage.setItem(AUTH_STORAGE_KEY, stored)
    if (legacy !== null) localStorage.setItem('eip.devUserId', legacy)
    const auth = await mountAuth()
    expect(auth().userId).toBe(expected)
  })

  it('瀏覽器封鎖本機儲存時，登入只在目前頁面有效且不拋錯', async () => {
    // 真實瀏覽器封鎖儲存時，讀取 window.localStorage 本身就會拋 SecurityError
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('blocked')
    })
    const auth = await mountAuth()
    expect(auth().userId).toBeNull()

    await act(async () => auth().signIn(2))
    expect(auth().userId).toBe(2)

    await act(async () => auth().signOut())
    expect(auth().userId).toBeNull()
  })
})

describe('Auth hook signs in and out', () => {
  it('登入、忽略不存在的 id、登出', async () => {
    const auth = await mountAuth()

    await act(async () => auth().signIn(2))
    expect(auth().userId).toBe(2)
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBe('2')

    await act(async () => auth().signIn(999))
    expect(auth().userId).toBe(2)
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBe('2')

    await act(async () => auth().signOut())
    expect(auth().userId).toBeNull()
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
  })

  it('不在 AuthProvider 裡使用會拋錯', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const container = document.createElement('div')
    root = createRoot(container)
    expect(() => act(() => root!.render(<Probe onAuth={captureAuth} />))).toThrow('useAuth 必須在 <AuthProvider> 裡使用')
  })
})

async function mountGuarded(path: string) {
  const routes = [
    {
      path: '/',
      element: (
        <RequireAuth>
          <p>需登入頁面</p>
          <DevRoleSwitcher />
          <CurrentUserProbe onUserId={captureUserId} />
        </RequireAuth>
      ),
      children: [{ path: 'files', element: null }],
    },
    { path: '/login', element: <p>登入頁</p> },
  ]
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () =>
    root!.render(
      <AuthProvider>
        <Probe onAuth={captureAuth} />
        <RouterProvider router={router} />
      </AuthProvider>,
    ),
  )
  return router
}

let currentUserId: number | null = null
function CurrentUserProbe({ onUserId }: { onUserId: (id: number) => void }) {
  onUserId(useCurrentUser().currentUser.id)
  return null
}
const captureUserId = (id: number) => {
  currentUserId = id
}

describe('Pages that require sign-in redirect signed-out visitors', () => {
  it('未登入開需登入頁 → 導向 /login 並記住完整原頁', async () => {
    const router = await mountGuarded('/files?folder=3#top')
    expect(router.state.location.pathname).toBe('/login')
    expect(router.state.location.state).toEqual({ from: '/files?folder=3#top' })
    expect(router.state.historyAction).toBe('REPLACE')
    expect(document.body.textContent).toContain('登入頁')
    expect(document.body.textContent).not.toContain('需登入頁面')
  })

  it('已登入時顯示頁面', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '3')
    const router = await mountGuarded('/files')
    expect(router.state.location.pathname).toBe('/files')
    expect(document.body.textContent).toContain('需登入頁面')
  })
})

describe('Current user is available only on pages that require sign-in', () => {
  it('開發用角色切換選誰就以誰登入', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '1')
    await mountGuarded('/files')
    expect(currentUserId).toBe(1)

    const select = document.querySelector('select')!
    await act(async () => {
      select.value = '3'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(currentUserId).toBe(3)
    expect(latest!.userId).toBe(3)
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBe('3')
  })

  it('需登入頁面以外呼叫 useCurrentUser 會拋錯', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const container = document.createElement('div')
    root = createRoot(container)
    expect(() => act(() => root!.render(<CurrentUserProbe onUserId={captureUserId} />))).toThrow('useCurrentUser 只能在需登入的頁面使用')
  })
})
