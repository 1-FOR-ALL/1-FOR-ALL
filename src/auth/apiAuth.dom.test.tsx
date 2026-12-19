// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '../types'
import { API_SESSION_KEY, forgetApiSessionInPage, readApiSession, writeApiSession } from './apiSession'
import { authorizedRequest } from './authApi'
import { AUTH_STORAGE_KEY, AuthProvider } from './AuthProvider'
import { useAuth } from './authContext'
import { useCurrentUser } from './currentUserContext'
import { RequireAuth } from './RequireAuth'
import { forgetSignOutInPage } from './signOutMarker'

/*
 * 改用後端 API（設定了 VITE_API_BASE_URL）時，共用外框的登入狀態：
 * 登入者來自登入憑證裡的後端員工，憑證到期或被後端拒絕時登出。
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// id 21 不在 mock 使用者（1～16）裡
const user: User = { id: 21, name: '後端員工', role: 'manager', department: 'hr' }
const meOf = (overrides: Record<string, unknown> = {}) => ({
  message: 'ok',
  data: { id: '21', name: '後端員工', job_grade: 'manager', department: 'hr', ...overrides },
})

let me: { status: number; body: unknown }
let root: Root | null = null
let router: ReturnType<typeof createMemoryRouter>

function Home() {
  const { currentUser } = useCurrentUser()
  const { signOut } = useAuth()
  return (
    <button data-home onClick={signOut}>
      {currentUser.id}｜{currentUser.name}｜{currentUser.role}
    </button>
  )
}

function Login() {
  const from = (useLocation().state as { from?: string } | null)?.from
  return <p data-login>{from ?? ''}</p>
}

async function mount(path = '/') {
  router = createMemoryRouter(
    [
      { path: '/login', element: <Login /> },
      {
        path: '*',
        element: (
          <RequireAuth>
            <Home />
          </RequireAuth>
        ),
      },
    ],
    { initialEntries: [path] },
  )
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
  await wait(0)
}

const wait = (ms: number) => act(async () => new Promise<void>((resolve) => setTimeout(resolve, ms)))
const home = () => document.querySelector<HTMLElement>('[data-home]')
const login = () => document.querySelector<HTMLElement>('[data-login]')

function signedIn(session: { token?: string; expiresIn?: number; user?: User } = {}) {
  writeApiSession({ token: session.token ?? 'tok', expiresAt: Date.now() + (session.expiresIn ?? 60_000), user: session.user ?? user })
  localStorage.setItem(AUTH_STORAGE_KEY, String((session.user ?? user).id))
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  forgetApiSessionInPage()
  forgetSignOutInPage()
  me = { status: 200, body: meOf() }
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === 'https://api.test/api/auth/me') return new Response(JSON.stringify(me.body), { status: me.status })
    return new Response(JSON.stringify({ message: 'Invalid or expired access token' }), { status: 401 })
  })
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('Signed-in state with the backend API', () => {
  it('重新整理後依登入憑證恢復登入，登入者是後端的員工', async () => {
    signedIn()
    await mount('/calendar')
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
  })

  it('沒有登入憑證時導向登入頁並記住原本要去的頁面', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '21')
    await mount('/calendar?view=week')
    expect(login()?.textContent).toBe('/calendar?view=week')
  })

  it('後端的角色變了：向後端確認後畫面跟著更新', async () => {
    signedIn({ user: { ...user, role: 'employee' } })
    me.body = meOf({ job_grade: 'admin' })
    await mount()
    expect(home()?.textContent).toBe('21｜後端員工｜admin')
    expect(readApiSession()?.user).toMatchObject({ role: 'admin', department: null })
  })

  it('登出時一併清掉登入憑證', async () => {
    signedIn()
    await mount()
    await act(async () => home()!.click())
    // 自己登出：不記住原本的頁面
    expect(login()?.textContent).toBe('')
    expect(localStorage.getItem(API_SESSION_KEY)).toBeNull()
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
  })

  it('登入憑證到期時登出，並記住原本要去的頁面', async () => {
    signedIn({ expiresIn: 80 })
    await mount('/calendar')
    expect(home()).not.toBeNull()
    await wait(200)
    expect(login()?.textContent).toBe('/calendar')
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
  })

  it('其他分頁以同一位重新登入換了新憑證：舊憑證到期時不登出', async () => {
    signedIn({ expiresIn: 80 })
    await mount()
    writeApiSession({ token: 'tok-2', expiresAt: Date.now() + 60_000, user })
    await wait(200)
    expect(home()).not.toBeNull()
  })

  it('需要登入的 API 被後端拒絕（401）時登出', async () => {
    signedIn()
    await mount()
    await act(async () => {
      await authorizedRequest('/api/employees').catch(() => {})
    })
    expect(login()?.textContent).toBe('/')
    expect(readApiSession()).toBeNull()
  })

  it('其他分頁登出（清掉登入紀錄與憑證）時跟著登出', async () => {
    signedIn()
    await mount()
    await act(async () => {
      localStorage.removeItem(API_SESSION_KEY)
      localStorage.removeItem(AUTH_STORAGE_KEY)
      window.dispatchEvent(new StorageEvent('storage', { key: AUTH_STORAGE_KEY, storageArea: localStorage }))
    })
    expect(login()).not.toBeNull()
  })
})
