// @vitest-environment happy-dom
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '../types'
import { API_SESSION_KEY, forgetApiSessionInPage, readApiSession, tokenFingerprint, writeApiSession } from './apiSession'
import { authorizedRequest, forgetPendingRejection } from './authApi'
import { AUTH_INITIAL_READ_RETRIES, AUTH_READ_RETRY_MS, AUTH_STORAGE_KEY, AuthProvider } from './AuthProvider'
import { useAuth, type AuthContextValue } from './authContext'
import { useCurrentUser } from './currentUserContext'
import { RequireAuth } from './RequireAuth'
import { forgetSignInRedirects, safeRedirectTarget } from './signInRedirect'
import { clearSignOutWindowName, forgetSignOutInPage } from './signOutMarker'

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
// 另一位後端員工：其他分頁換人登入時用，憑證是 tok-b
const userB: User = { id: 22, name: '另一位', role: 'employee', department: 'it' }
const meOfB = { message: 'ok', data: { id: '22', name: '另一位', job_grade: 'staff', department: 'it' } }

let me: { status: number; body: unknown }
let root: Root | null = null
let router: ReturnType<typeof createMemoryRouter>
let auth: AuthContextValue

/** 把目前的登入狀態交給測試（在 effect 裡記下，畫面更新後才讀） */
function Capture() {
  const value = useAuth()
  useEffect(() => {
    auth = value
  }, [value])
  return null
}

function Home() {
  const { currentUser } = useCurrentUser()
  const { signOut } = useAuth()
  return (
    <button data-home onClick={signOut}>
      {currentUser.id}｜{currentUser.name}｜{currentUser.role}
    </button>
  )
}

/** 登入頁顯示過幾次：用來確認過程中沒有先被送去登入頁再回來 */
let loginShown = 0

/** 和真正的登入頁一樣：原本要去的頁面經過 safeRedirectTarget（已作廢的不採用），登入狀態變動時重畫 */
function Login() {
  useAuth()
  const state = useLocation().state as { from?: string | { path: string } } | null
  const path = typeof state?.from === 'object' ? state.from.path : state?.from
  const from = path !== undefined && safeRedirectTarget(state) === path ? path : undefined
  useEffect(() => {
    loginShown += 1
  }, [])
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
        <Capture />
        <RouterProvider router={router} />
      </AuthProvider>,
    ),
  )
  await wait(0)
}

const wait = (ms: number) => act(async () => new Promise<void>((resolve) => setTimeout(resolve, ms)))
const home = () => document.querySelector<HTMLElement>('[data-home]')
const login = () => document.querySelector<HTMLElement>('[data-login]')

/** 已登入：後端模式的共用登入狀態只有登入憑證這一筆，不寫示範模式的登入紀錄 */
function signedIn(session: { token?: string; expiresIn?: number; user?: User } = {}) {
  writeApiSession({ token: session.token ?? 'tok', expiresAt: Date.now() + (session.expiresIn ?? 60_000), user: session.user ?? user })
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  forgetApiSessionInPage()
  forgetSignOutInPage()
  clearSignOutWindowName()
  forgetPendingRejection()
  forgetSignInRedirects()
  me = { status: 200, body: meOf() }
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const token = (init?.headers as Record<string, string> | undefined)?.Authorization
    if (url === 'https://api.test/api/auth/me' && token === 'Bearer tok-b') return new Response(JSON.stringify(meOfB), { status: 200 })
    if (url === 'https://api.test/api/auth/me') return new Response(JSON.stringify(me.body), { status: me.status })
    return new Response(JSON.stringify({ message: 'Invalid or expired access token' }), { status: 401 })
  })
})

afterEach(() => {
  unmount()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

function unmount() {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
}

/** 模擬重新整理：頁面記憶體裡的東西都沒了，localStorage、sessionStorage 還在 */
async function reload(path = '/') {
  unmount()
  forgetApiSessionInPage()
  forgetSignOutInPage()
  await mount(path)
}

/** 其他分頁改了 localStorage：直接改存檔再送 storage 事件（不經過這個頁面的 writeApiSession） */
async function fromOtherTab(key: string, value: string | null) {
  await act(async () => {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
    window.dispatchEvent(new StorageEvent('storage', { key, storageArea: localStorage }))
  })
}

const sessionOf = (who: User, token: string) => JSON.stringify({ token, expiresAt: Date.now() + 60_000, user: who })
/** 真正的 localStorage：breakStorage 換掉 window.localStorage 的期間，測試仍用它看存檔 */
const realStorage = window.localStorage
const storedSession = () => JSON.parse(realStorage.getItem(API_SESSION_KEY) ?? 'null') as { token: string; user: User } | null

/** 讓 localStorage 的某個操作對指定的鍵拋錯，其他照常；回傳還原的函式 */
function breakStorage(method: 'getItem' | 'setItem' | ('getItem' | 'setItem')[], key: string) {
  const methods: string[] = Array.isArray(method) ? method : [method]
  const broken = new Proxy(realStorage, {
    get(target, property) {
      if (typeof property === 'string' && methods.includes(property)) {
        return (name: string, ...rest: string[]) => {
          if (name === key) throw new DOMException('blocked', 'SecurityError')
          return (target[property as 'getItem' | 'setItem'] as (...args: string[]) => unknown).call(target, name, ...rest)
        }
      }
      const value = Reflect.get(target, property)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  const spy = vi.spyOn(window, 'localStorage', 'get').mockReturnValue(broken)
  return () => spy.mockRestore()
}

/** 真正的 sessionStorage：breakMarkerRead 換掉 window.sessionStorage 的期間，測試仍用它看登出標記 */
const realSession = window.sessionStorage
/** 只讓 sessionStorage 裡的登出標記讀不到（共用的 localStorage 照常）；回傳恢復讀取的函式 */
function breakMarkerRead() {
  const real = window.sessionStorage
  const broken = new Proxy(real, {
    get(target, property) {
      if (property === 'getItem') {
        return (name: string) => {
          if (name === 'eip.auth.signedOut.v1') throw new DOMException('blocked', 'SecurityError')
          return target.getItem(name)
        }
      }
      const value = Reflect.get(target, property)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  const spy = vi.spyOn(window, 'sessionStorage', 'get').mockReturnValue(broken)
  return () => spy.mockRestore()
}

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
    signedIn({ expiresIn: 400 })
    await mount('/calendar')
    expect(home()).not.toBeNull()
    await wait(600)
    expect(login()?.textContent).toBe('/calendar')
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
  })

  it('其他分頁以同一位重新登入換了新憑證：舊憑證到期時不登出', async () => {
    signedIn({ expiresIn: 400 })
    await mount()
    writeApiSession({ token: 'tok-2', expiresAt: Date.now() + 60_000, user })
    await wait(600)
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

  it('其他分頁登出（清掉登入憑證）時跟著登出，不算登入逾時', async () => {
    signedIn()
    await mount('/calendar')
    await fromOtherTab(API_SESSION_KEY, null)
    // 一般登出：不記原本的頁面（那是上一位登入者的頁面）
    expect(login()?.textContent).toBe('')
    expect(auth.sessionEnded).toBe(false)
  })

  it('示範模式的登入紀錄（eip.auth.v1）不影響後端模式：不讀、登入時也不寫', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '1')
    await mount()
    expect(login()).not.toBeNull()
    await act(async () => {
      writeApiSession({ token: 'tok', expiresAt: Date.now() + 60_000, user })
      auth.signIn(21)
      await router.navigate('/')
    })
    await wait(0)
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBe('1')
    // 其他分頁改了那個鍵：不理會
    await fromOtherTab(AUTH_STORAGE_KEY, '2')
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
    await reload()
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
  })
})

describe('其他分頁換人登入', () => {
  it('共用的憑證換成另一位的：舊分頁不清掉新登入，直接換成新的登入者', async () => {
    signedIn()
    await mount('/calendar')
    await fromOtherTab(API_SESSION_KEY, sessionOf(userB, 'tok-b'))
    await wait(0)
    expect(home()?.textContent).toBe('22｜另一位｜employee')
    expect(storedSession()).toMatchObject({ token: 'tok-b', user: { id: 22 } })
    // 稍後的補讀不會再改動
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(home()?.textContent).toBe('22｜另一位｜employee')
    expect(storedSession()).toMatchObject({ token: 'tok-b', user: { id: 22 } })
  })
})

describe('暫時讀不到登入憑證', () => {
  it('登入後讀取暫時失敗：不登出、不清掉憑證，恢復後不用重新登入', async () => {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('getItem', API_SESSION_KEY)
    await act(async () => {
      await router.navigate('/projects')
    })
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
    await fromOtherTab('unrelated', '1')
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(home()).not.toBeNull()
    restore()
    await act(async () => {
      await router.navigate('/files')
    })
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
    expect(storedSession()).toMatchObject({ token: 'tok', user: { id: 21 } })
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
  })

  it('載入時就讀不到：不記成登出，讀得到後恢復登入', async () => {
    signedIn()
    forgetApiSessionInPage()
    const restore = breakStorage('getItem', API_SESSION_KEY)
    await mount('/calendar')
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(home()).toBeNull()
    // 需要登入的 API：這次不送（狀態 0），也不通知登出
    await act(async () => {
      await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 0 })
    })
    expect(storedSession()).toMatchObject({ token: 'tok' })
    expect(realStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
    restore()
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(auth.userId).toBe(21)
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
    await reload('/calendar')
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
  })
})

describe('登入憑證到期但計時還沒觸發', () => {
  it('換頁時發現到期：當成登入逾時，記住要去的頁面', async () => {
    signedIn()
    await mount('/calendar')
    const later = Date.now() + 120_000
    vi.spyOn(Date, 'now').mockReturnValue(later)
    await act(async () => {
      await router.navigate('/projects?tab=1')
    })
    expect(login()?.textContent).toBe('/projects?tab=1')
    expect(auth.sessionEnded).toBe(true)
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
  })

  it('頁面還原（pageshow）時發現到期：一樣記住原本的頁面', async () => {
    signedIn()
    await mount('/calendar?view=week#today')
    const later = Date.now() + 120_000
    vi.spyOn(Date, 'now').mockReturnValue(later)
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(login()?.textContent).toBe('/calendar?view=week#today')
    expect(auth.sessionEnded).toBe(true)
  })

  it('自己登出不算登入逾時', async () => {
    signedIn()
    await mount('/calendar')
    await act(async () => home()!.click())
    expect(auth.sessionEnded).toBe(false)
    expect(login()?.textContent).toBe('')
  })
})

describe('登入憑證寫不進存檔', () => {
  it('同一位重新登入、新憑證只存在目前頁面：重新整理後不用舊憑證恢復登入', async () => {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('setItem', API_SESSION_KEY)
    let persisted = true
    await act(async () => {
      persisted = writeApiSession({ token: 'tok-2', expiresAt: Date.now() + 60_000, user })
      auth.signIn(21)
    })
    expect(persisted).toBe(false)
    expect(home()).not.toBeNull()
    expect(readApiSession()?.token).toBe('tok-2')
    // 存檔裡還是舊的憑證
    expect(storedSession()).toMatchObject({ token: 'tok' })
    restore()
    await reload('/calendar')
    expect(home()).toBeNull()
    expect(login()).not.toBeNull()
  })

  it('憑證有存進去時，重新整理後照常恢復登入', async () => {
    signedIn()
    await mount('/calendar')
    await act(async () => {
      writeApiSession({ token: 'tok-2', expiresAt: Date.now() + 60_000, user })
      auth.signIn(21)
    })
    await reload('/calendar')
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
    expect(readApiSession()?.token).toBe('tok-2')
  })
})

describe('暫時讀不到存檔時，先前讀到的舊憑證到期', () => {
  /** 其他分頁以同一位重新登入：存檔換成新 token（這個頁面讀不到存檔，只收到事件） */
  async function otherTabRenews(expiresAt: number) {
    await act(async () => {
      realStorage.setItem(API_SESSION_KEY, JSON.stringify({ token: 'tok-2', expiresAt, user }))
      window.dispatchEvent(new StorageEvent('storage', { key: API_SESSION_KEY, storageArea: realStorage }))
    })
  }

  it('換頁時發現：不清掉其他分頁的新憑證，讀得到後用新憑證繼續', async () => {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('getItem', API_SESSION_KEY)
    const later = Date.now() + 120_000
    await otherTabRenews(later + 600_000)
    vi.spyOn(Date, 'now').mockReturnValue(later)
    await act(async () => {
      await router.navigate('/projects')
    })
    // 舊憑證到期、又讀不到存檔：暫停顯示，不登出、不清存檔
    expect(home()).toBeNull()
    expect(login()).toBeNull()
    expect(storedSession()).toMatchObject({ token: 'tok-2' })
    expect(realStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(login()).toBeNull()
    expect(storedSession()).toMatchObject({ token: 'tok-2' })
    restore()
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
    expect(readApiSession()?.token).toBe('tok-2')
    expect(realStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
    expect(auth.sessionEnded).toBe(false)
  })

  it('到期計時觸發：不清掉其他分頁的新憑證，讀得到後用新憑證繼續', async () => {
    signedIn({ expiresIn: 400 })
    await mount('/calendar')
    const restore = breakStorage('getItem', API_SESSION_KEY)
    await otherTabRenews(Date.now() + 600_000)
    await wait(600)
    expect(login()).toBeNull()
    expect(storedSession()).toMatchObject({ token: 'tok-2' })
    expect(realStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
    restore()
    await wait(AUTH_READ_RETRY_MS + 100)
    await act(async () => {
      await router.navigate('/projects')
    })
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
    expect(readApiSession()?.token).toBe('tok-2')
    expect(auth.sessionEnded).toBe(false)
  })

  it('讀得到之後存檔裡真的到期了：才當成登入逾時', async () => {
    signedIn({ expiresIn: 400 })
    await mount('/calendar')
    const restore = breakStorage('getItem', API_SESSION_KEY)
    await wait(600)
    expect(login()).toBeNull()
    expect(realStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
    restore()
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(login()?.textContent).toBe('/calendar')
    expect(auth.sessionEnded).toBe(true)
  })

  it('讀不到存檔時後端回 401：不清掉存檔（可能已是其他分頁的新憑證）', async () => {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('getItem', API_SESSION_KEY)
    await otherTabRenews(Date.now() + 600_000)
    await act(async () => {
      await authorizedRequest('/api/employees').catch(() => {})
    })
    expect(login()).toBeNull()
    expect(storedSession()).toMatchObject({ token: 'tok-2' })
    expect(realStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
    restore()
  })
})

describe('換人登入時新憑證寫不進存檔', () => {
  async function signInAsBInPageOnly(expiresIn = 60_000) {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('setItem', API_SESSION_KEY)
    await act(async () => {
      writeApiSession({ token: 'tok-b', expiresAt: Date.now() + expiresIn, user: userB })
      auth.signIn(22)
    })
    await wait(0)
    restore()
  }

  it('這個頁面顯示新的人，共用的憑證與登入紀錄仍是原本那位；重新整理後回登入頁', async () => {
    await signInAsBInPageOnly()
    expect(home()?.textContent).toBe('22｜另一位｜employee')
    // 其他分頁依共用存檔判斷：仍是 A
    expect(storedSession()).toMatchObject({ token: 'tok', user: { id: 21 } })
    expect(realStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
    await reload('/calendar')
    expect(home()).toBeNull()
    expect(login()).not.toBeNull()
    expect(storedSession()).toMatchObject({ token: 'tok', user: { id: 21 } })
    expect(realStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
  })

  it('只存在這個頁面的憑證到期：只結束這個頁面的登入，共用的存檔不動', async () => {
    await signInAsBInPageOnly(400)
    expect(home()?.textContent).toBe('22｜另一位｜employee')
    await wait(600)
    expect(login()?.textContent).toBe('/calendar')
    expect(auth.sessionEnded).toBe(true)
    expect(storedSession()).toMatchObject({ token: 'tok', user: { id: 21 } })
    expect(realStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
  })
})

describe('向後端確認登入者的回應晚到', () => {
  /** 讓 tok 的 /api/auth/me 先等著，回傳用來放行的函式 */
  function holdMe() {
    let release: (body: unknown) => void = () => {}
    const pending = new Promise<unknown>((resolve) => (release = resolve))
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(await pending), { status: 200 }))
    return (overrides: Record<string, unknown>) => release(meOf(overrides))
  }

  it('這期間讀不到存檔、其他分頁已換成新憑證：不把舊 token 和舊到期時間寫回去', async () => {
    const release = holdMe()
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('getItem', API_SESSION_KEY)
    const renewedUntil = Date.now() + 600_000
    await act(async () => {
      realStorage.setItem(API_SESSION_KEY, JSON.stringify({ token: 'tok-2', expiresAt: renewedUntil, user }))
      window.dispatchEvent(new StorageEvent('storage', { key: API_SESSION_KEY, storageArea: realStorage }))
    })
    await act(async () => release({ name: '改名了' }))
    await wait(0)
    expect(storedSession()).toMatchObject({ token: 'tok-2', expiresAt: renewedUntil, user: { name: '後端員工' } })
    restore()
  })

  it('這期間其他分頁已換成新憑證（讀得到存檔）：一樣不寫回', async () => {
    const release = holdMe()
    signedIn()
    await mount('/calendar')
    const renewedUntil = Date.now() + 600_000
    await fromOtherTab(API_SESSION_KEY, JSON.stringify({ token: 'tok-2', expiresAt: renewedUntil, user }))
    await act(async () => release({ name: '改名了' }))
    await wait(0)
    expect(storedSession()).toMatchObject({ token: 'tok-2', expiresAt: renewedUntil, user: { name: '後端員工' } })
  })

  it('憑證只存在目前頁面：更新只留在這個頁面，共用的存檔不動', async () => {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('setItem', API_SESSION_KEY)
    const release = holdMe()
    await act(async () => {
      writeApiSession({ token: 'tok-b', expiresAt: Date.now() + 60_000, user: userB })
      auth.signIn(22)
    })
    await wait(0)
    restore()
    await act(async () => release({ id: '22', name: '另一位改名了', job_grade: 'staff', department: 'it' }))
    await wait(0)
    expect(home()?.textContent).toBe('22｜另一位改名了｜employee')
    expect(storedSession()).toMatchObject({ token: 'tok', user: { id: 21, name: '後端員工' } })
  })
})

describe('示範模式的登入紀錄寫不進去', () => {
  it('換人登入時憑證有存進去：這個頁面與重新整理後的頁面都是新的人，憑證也是新的', async () => {
    signedIn()
    localStorage.setItem(AUTH_STORAGE_KEY, '21')
    await mount('/calendar')
    const restore = breakStorage('setItem', AUTH_STORAGE_KEY)
    await act(async () => {
      writeApiSession({ token: 'tok-b', expiresAt: Date.now() + 60_000, user: userB })
      auth.signIn(22)
    })
    await wait(0)
    expect(home()?.textContent).toBe('22｜另一位｜employee')
    expect(storedSession()).toMatchObject({ token: 'tok-b', user: { id: 22 } })
    // 舊的登入紀錄鍵停在 21 也無妨：後端模式不讀它
    expect(realStorage.getItem(AUTH_STORAGE_KEY)).toBe('21')
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(home()?.textContent).toBe('22｜另一位｜employee')
    await reload('/calendar')
    expect(home()?.textContent).toBe('22｜另一位｜employee')
    expect(readApiSession()?.token).toBe('tok-b')
    restore()
  })
})

describe('讀不到存檔時後端拒絕了憑證（401）', () => {
  it('讀得到之後存檔仍是被拒絕的那一份：登出，並記住原本的頁面', async () => {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('getItem', API_SESSION_KEY)
    await act(async () => {
      await authorizedRequest('/api/employees').catch(() => {})
    })
    // 還讀不到：先不登出
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(login()).toBeNull()
    expect(storedSession()).toMatchObject({ token: 'tok' })
    restore()
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(login()?.textContent).toBe('/calendar')
    expect(auth.sessionEnded).toBe(true)
    expect(storedSession()).toBeNull()
  })

  it('讀得到之後存檔已是其他分頁的新憑證：不登出', async () => {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('getItem', API_SESSION_KEY)
    await act(async () => {
      await authorizedRequest('/api/employees').catch(() => {})
    })
    await act(async () => {
      realStorage.setItem(API_SESSION_KEY, JSON.stringify({ token: 'tok-2', expiresAt: Date.now() + 600_000, user }))
      window.dispatchEvent(new StorageEvent('storage', { key: API_SESSION_KEY, storageArea: realStorage }))
    })
    restore()
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
    expect(auth.sessionEnded).toBe(false)
    expect(storedSession()).toMatchObject({ token: 'tok-2' })
  })
})

describe('補讀時才確認憑證到期', () => {
  it('換頁時讀不到存檔、補讀時確認已到期：當成登入逾時，記住要去的頁面', async () => {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('getItem', API_SESSION_KEY)
    // 到期的計時還沒觸發（例如電腦休眠）
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 120_000)
    await act(async () => {
      await router.navigate('/projects?tab=1#top')
    })
    expect(login()).toBeNull()
    restore()
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(login()?.textContent).toBe('/projects?tab=1#top')
    expect(auth.sessionEnded).toBe(true)
  })
})

describe('登入逾時後其他分頁重新登入', () => {
  it('同步成已登入後不再是登入逾時：之後自己登出不記原本的頁面', async () => {
    signedIn({ expiresIn: 400 })
    await mount('/calendar')
    await wait(600)
    expect(auth.sessionEnded).toBe(true)
    await fromOtherTab(API_SESSION_KEY, sessionOf(user, 'tok-2'))
    await wait(0)
    expect(auth.userId).toBe(21)
    expect(auth.sessionEnded).toBe(false)
    await act(async () => {
      await router.navigate('/calendar')
    })
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
    await act(async () => home()!.click())
    expect(login()?.textContent).toBe('')
  })
})

describe('同一位換成較早到期的憑證', () => {
  it('到期計時跟著新憑證重排：新憑證到期時登出', async () => {
    signedIn()
    await mount('/calendar')
    await fromOtherTab(API_SESSION_KEY, JSON.stringify({ token: 'tok-2', expiresAt: Date.now() + 400, user }))
    expect(home()).not.toBeNull()
    await wait(600)
    expect(login()?.textContent).toBe('/calendar')
    expect(auth.sessionEnded).toBe(true)
  })

  it('其他分頁寫入的憑證已經到期：當成登入逾時', async () => {
    signedIn()
    await mount('/calendar')
    await fromOtherTab(API_SESSION_KEY, JSON.stringify({ token: 'tok-2', expiresAt: Date.now() - 1, user }))
    await wait(0)
    expect(login()?.textContent).toBe('/calendar')
    expect(auth.sessionEnded).toBe(true)
  })
})

describe('連不上後端、刪不掉存檔', () => {
  it('向後端確認登入者時連不上：沿用存下來的登入者，不登出', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch')
    })
    signedIn()
    await mount('/calendar')
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
    expect(storedSession()).toMatchObject({ token: 'tok' })
  })

  it('登出時憑證刪不掉也改寫不了：這個分頁維持登出，並提示其他分頁可能仍登入', async () => {
    signedIn()
    await mount('/calendar')
    const blocked = new Proxy(realStorage, {
      get(target, property) {
        if (property === 'removeItem' || property === 'setItem') {
          return (name: string, ...rest: string[]) => {
            if (name === API_SESSION_KEY) throw new DOMException('blocked', 'SecurityError')
            return (target[property] as (...args: string[]) => unknown).call(target, name, ...rest)
          }
        }
        const value = Reflect.get(target, property)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
    const spy = vi.spyOn(window, 'localStorage', 'get').mockReturnValue(blocked)
    await act(async () => home()!.click())
    expect(login()).not.toBeNull()
    expect(auth.userId).toBeNull()
    expect(auth.otherTabsMayStillBeSignedIn).toBe(true)
    expect(storedSession()).toMatchObject({ token: 'tok' })
    spy.mockRestore()
    await reload('/calendar')
    expect(login()).not.toBeNull()
  })
})

describe('讀不到存檔時其他分頁換人或登出', () => {
  /** 其他分頁改了存檔（這個頁面讀不到，只收到事件） */
  async function otherTabSets(value: string | null) {
    await act(async () => {
      if (value === null) realStorage.removeItem(API_SESSION_KEY)
      else realStorage.setItem(API_SESSION_KEY, value)
      // storageArea 用這個頁面看到的 localStorage（讀取被擋的那一個）：AuthProvider 會確認事件來自 localStorage
      const event = new StorageEvent('storage', { key: API_SESSION_KEY })
      Object.defineProperty(event, 'storageArea', { value: window.localStorage })
      window.dispatchEvent(event)
    })
  }

  it('其他分頁換成另一位：讀不到時先維持原狀，讀得到後這個頁面自己換成新的人', async () => {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('getItem', API_SESSION_KEY)
    await otherTabSets(sessionOf(userB, 'tok-b'))
    // 還讀不到：沿用先前讀到、仍有效的憑證，不登出
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
    restore()
    // 只等一輪補讀，不另外送事件
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(home()?.textContent).toBe('22｜另一位｜employee')
    expect(storedSession()).toMatchObject({ token: 'tok-b', user: { id: 22 } })
  })

  it('其他分頁登出：讀得到後這個頁面跟著一般登出', async () => {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('getItem', API_SESSION_KEY)
    await otherTabSets(null)
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
    restore()
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(login()?.textContent).toBe('')
    expect(auth.sessionEnded).toBe(false)
  })
})

describe('只在這個頁面登入的人自己登出', () => {
  it('只結束這個頁面的登入：共用存檔裡另一位的憑證不動，不算登入逾時', async () => {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('setItem', API_SESSION_KEY)
    await act(async () => {
      writeApiSession({ token: 'tok-b', expiresAt: Date.now() + 60_000, user: userB })
      auth.signIn(22)
    })
    await wait(0)
    restore()
    expect(home()?.textContent).toBe('22｜另一位｜employee')
    await act(async () => home()!.click())
    expect(login()?.textContent).toBe('')
    expect(auth.userId).toBeNull()
    expect(auth.sessionEnded).toBe(false)
    expect(storedSession()).toMatchObject({ token: 'tok', user: { id: 21 } })
    // 這個分頁登出過：重新整理後仍是登出
    await reload('/calendar')
    expect(login()).not.toBeNull()
    expect(storedSession()).toMatchObject({ token: 'tok', user: { id: 21 } })
  })
})

describe('載入時第一次讀取就失敗', () => {
  it('補讀前不導向登入頁；讀得到後直接顯示原本的頁面，網址不變', async () => {
    signedIn()
    forgetApiSessionInPage()
    const restore = breakStorage('getItem', API_SESSION_KEY)
    await mount('/calendar?view=week#today')
    expect(auth.checking).toBe(true)
    expect(login()).toBeNull()
    expect(home()).toBeNull()
    restore()
    await wait(AUTH_READ_RETRY_MS + 100)
    // 沒有重新掛載：原頁直接顯示
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
    expect(auth.checking).toBe(false)
    const { pathname, search, hash } = router.state.location
    expect(pathname + search + hash).toBe('/calendar?view=week#today')
  })

  it('讀得到後確定沒有憑證：導向登入頁並記住原本的頁面', async () => {
    const restore = breakStorage('getItem', API_SESSION_KEY)
    await mount('/calendar?view=week#today')
    expect(login()).toBeNull()
    restore()
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(login()?.textContent).toBe('/calendar?view=week#today')
    expect(auth.checking).toBe(false)
  })

  it('瀏覽器一直封鎖讀取：補讀幾次後導向登入頁（記住原本的頁面），仍然可以登入', async () => {
    signedIn()
    forgetApiSessionInPage()
    const restore = breakStorage('getItem', API_SESSION_KEY)
    await mount('/calendar?view=week#today')
    await wait(AUTH_READ_RETRY_MS * (AUTH_INITIAL_READ_RETRIES - 1) + 100)
    expect(login()).toBeNull()
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.checking).toBe(false)
    expect(login()?.textContent).toBe('/calendar?view=week#today')
    // 登入入口可以用
    await act(async () => {
      writeApiSession({ token: 'tok-new', expiresAt: Date.now() + 60_000, user })
      auth.signIn(21)
      await router.navigate('/calendar')
    })
    await wait(0)
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
    restore()
  }, 10_000)
})

describe('只存在這個頁面的憑證剛到期時，其他分頁登入', () => {
  it('到期的計時還沒觸發就收到新憑證：跟上新的登入，不被送去登入頁', async () => {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('setItem', API_SESSION_KEY)
    await act(async () => {
      writeApiSession({ token: 'tok-b', expiresAt: Date.now() + 60_000, user: userB })
      auth.signIn(22)
    })
    await wait(0)
    restore()
    expect(home()?.textContent).toBe('22｜另一位｜employee')
    // 這個頁面的憑證已過到期時間，計時還沒觸發；這時其他分頁以 B 登入、憑證存進共用存檔
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 120_000)
    loginShown = 0
    // 不包在 act 裡：和瀏覽器一樣，同一個事件的兩個監聽函式之間畫面可能先更新
    localStorage.setItem(API_SESSION_KEY, sessionOf(userB, 'tok-b2'))
    window.dispatchEvent(new StorageEvent('storage', { key: API_SESSION_KEY, storageArea: localStorage }))
    await wait(50)
    expect(loginShown).toBe(0)
    expect(login()).toBeNull()
    expect(home()?.textContent).toBe('22｜另一位｜employee')
    expect(auth.sessionEnded).toBe(false)
    expect(readApiSession()?.token).toBe('tok-b2')
  })
})

describe('呼叫 API 時發現登入憑證已到期（計時還沒觸發）', () => {
  it('當成登入逾時：登出並記住原本的頁面', async () => {
    signedIn()
    await mount('/calendar')
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 120_000)
    await act(async () => {
      await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 401 })
    })
    expect(login()?.textContent).toBe('/calendar')
    expect(auth.sessionEnded).toBe(true)
  })
})

describe('其他分頁登出後，同步的事件還沒到就呼叫 API', () => {
  it('不當成登入逾時：一般登出，不記原本的頁面', async () => {
    signedIn()
    await mount('/calendar')
    // 其他分頁清掉了憑證，這個頁面還沒收到 storage 事件
    localStorage.removeItem(API_SESSION_KEY)
    await act(async () => {
      await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 401 })
    })
    expect(login()?.textContent).toBe('')
    expect(auth.sessionEnded).toBe(false)
  })
})

describe('載入時讀取失敗，掛載前就恢復', () => {
  it.each([1, 2, 3])('前 %i 次讀取拋錯後恢復：不等 pageshow 或其他事件，直接顯示原本的頁面，不會停在空白或被送去登入頁', async (count) => {
    signedIn()
    forgetApiSessionInPage()
    let failures = count
    const flaky = new Proxy(realStorage, {
      get(target, property) {
        if (property === 'getItem') {
          return (name: string) => {
            if (name === API_SESSION_KEY && failures > 0) {
              failures -= 1
              throw new DOMException('blocked', 'SecurityError')
            }
            return target.getItem(name)
          }
        }
        const value = Reflect.get(target, property)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
    const spy = vi.spyOn(window, 'localStorage', 'get').mockReturnValue(flaky)
    await mount('/calendar?view=week#today')
    await wait(50)
    expect(auth.checking).toBe(false)
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
    const { pathname, search, hash } = router.state.location
    expect(pathname + search + hash).toBe('/calendar?view=week#today')
    spy.mockRestore()
  })
})

describe('其他分頁剛登入、這個頁面還沒收到通知就按登出', () => {
  /** 其他分頁寫入新憑證，storage 事件還沒送到這個頁面 */
  const writtenByOtherTab = (who: User, token: string) => localStorage.setItem(API_SESSION_KEY, sessionOf(who, token))
  /** 剛才那次寫入的 storage 事件現在才送到 */
  const lateEvent = () =>
    act(async () => void window.dispatchEvent(new StorageEvent('storage', { key: API_SESSION_KEY, storageArea: localStorage })))

  it('共用存檔已換成另一位的憑證：只結束這個頁面的登入，不刪掉對方的憑證', async () => {
    signedIn()
    await mount('/calendar?view=week#today')
    writtenByOtherTab(userB, 'tok-new')
    await act(async () => auth.signOut())
    expect(login()?.textContent).toBe('')
    expect(auth.userId).toBeNull()
    expect(auth.sessionEnded).toBe(false)
    expect(storedSession()).toMatchObject({ token: 'tok-new', user: { id: 22 } })
  })

  it('另一位的憑證的事件在登出後才送到：這個頁面維持登出，重新整理後也是', async () => {
    signedIn()
    await mount('/calendar')
    writtenByOtherTab(userB, 'tok-new')
    await act(async () => auth.signOut())
    await lateEvent()
    expect(auth.userId).toBeNull()
    expect(login()).not.toBeNull()
    expect(storedSession()).toMatchObject({ token: 'tok-new' })
    await reload('/calendar')
    expect(home()).toBeNull()
    expect(login()).not.toBeNull()
  })

  it('登出之後其他分頁才登入（存檔換成更新的一份）：照常跟上', async () => {
    signedIn()
    await mount('/calendar')
    writtenByOtherTab(userB, 'tok-new')
    await act(async () => auth.signOut())
    await lateEvent()
    await fromOtherTab(API_SESSION_KEY, sessionOf(userB, 'tok-newer'))
    expect(auth.userId).toBe(22)
  })

  it('共用存檔已換成同一位換發的新憑證：登出的就是這個帳號，一併清除，事件送到後仍是登出', async () => {
    signedIn()
    await mount('/calendar')
    writtenByOtherTab(user, 'tok-new')
    await act(async () => auth.signOut())
    expect(login()?.textContent).toBe('')
    expect(auth.sessionEnded).toBe(false)
    expect(storedSession()).toBeNull()
    await lateEvent()
    expect(auth.userId).toBeNull()
    expect(login()).not.toBeNull()
  })

  it('共用存檔仍是這個頁面的憑證：照常清除', async () => {
    signedIn()
    await mount('/calendar')
    await act(async () => auth.signOut())
    expect(login()?.textContent).toBe('')
    expect(localStorage.getItem(API_SESSION_KEY)).toBeNull()
  })

  it('分頁同步換成新憑證之後再登出：清掉的是新的那一份', async () => {
    signedIn()
    await mount('/calendar')
    await fromOtherTab(API_SESSION_KEY, sessionOf(user, 'tok-2'))
    await act(async () => auth.signOut())
    expect(login()?.textContent).toBe('')
    expect(localStorage.getItem(API_SESSION_KEY)).toBeNull()
  })

  it('登出時讀不到存檔：先只結束這個頁面的登入，讀得到後把這個頁面的憑證清掉', async () => {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('getItem', API_SESSION_KEY)
    await act(async () => auth.signOut())
    expect(login()?.textContent).toBe('')
    expect(auth.sessionEnded).toBe(false)
    // 還讀不到：不知道存檔裡是哪一份，先不動
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(storedSession()).toMatchObject({ token: 'tok' })
    restore()
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(storedSession()).toBeNull()
    // 之後新開的分頁不會以登出的那一位登入
    await reload('/calendar')
    expect(home()).toBeNull()
  })

  it('登出時讀不到存檔，讀得到後已是另一位的憑證：不刪，這個頁面維持登出', async () => {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('getItem', API_SESSION_KEY)
    await act(async () => auth.signOut())
    realStorage.setItem(API_SESSION_KEY, sessionOf(userB, 'tok-b'))
    restore()
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(storedSession()).toMatchObject({ token: 'tok-b' })
    await lateEvent()
    expect(auth.userId).toBeNull()
  })

  it('登出時讀不到存檔，之後其他分頁只更新同一份憑證的姓名：不會把這個頁面登入回去', async () => {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('getItem', API_SESSION_KEY)
    await act(async () => auth.signOut())
    restore()
    await fromOtherTab(API_SESSION_KEY, sessionOf({ ...user, name: '改名了' }, 'tok'))
    expect(auth.userId).toBeNull()
    expect(login()).not.toBeNull()
    expect(storedSession()).toBeNull()
  })

  it('登出後又在這個頁面登入：不會把新的登入清掉', async () => {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('getItem', API_SESSION_KEY)
    await act(async () => auth.signOut())
    restore()
    await act(async () => {
      writeApiSession({ token: 'tok-again', expiresAt: Date.now() + 60_000, user })
      auth.signIn(21)
    })
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(auth.userId).toBe(21)
    expect(storedSession()).toMatchObject({ token: 'tok-again' })
  })
})

describe('暫時取不到 window.localStorage', () => {
  it('這期間其他分頁登出：事件不漏掉，取得到後跟著一般登出', async () => {
    signedIn()
    await mount('/calendar')
    const spy = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    await act(async () => {
      realStorage.removeItem(API_SESSION_KEY)
      window.dispatchEvent(new StorageEvent('storage', { key: API_SESSION_KEY, storageArea: realStorage }))
    })
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
    spy.mockRestore()
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(login()?.textContent).toBe('')
    expect(auth.sessionEnded).toBe(false)
  })
})

describe('只存在這個頁面的憑證到期時，有分頁同步在等補讀', () => {
  async function signInAsBInPageOnly(expiresIn: number) {
    signedIn()
    await mount('/calendar?view=week#today')
    const restore = breakStorage('setItem', API_SESSION_KEY)
    await act(async () => {
      writeApiSession({ token: 'tok-b', expiresAt: Date.now() + expiresIn, user: userB })
      auth.signIn(22)
    })
    await wait(0)
    restore()
  }
  /** 其他分頁寫入新憑證並送出事件；這個頁面這時讀不到存檔 */
  function otherTabSignsInWhileUnreadable(raw: string | null) {
    const restore = breakStorage('getItem', API_SESSION_KEY)
    if (raw === null) realStorage.removeItem(API_SESSION_KEY)
    else realStorage.setItem(API_SESSION_KEY, raw)
    window.dispatchEvent(new StorageEvent('storage', { key: API_SESSION_KEY, storageArea: window.localStorage }))
    return restore
  }

  it('到期計時先觸發：不取消補讀，讀得到後跟上其他分頁的新登入，留在原本的頁面', async () => {
    await signInAsBInPageOnly(400)
    const restore = otherTabSignsInWhileUnreadable(sessionOf(userB, 'tok-b2'))
    loginShown = 0
    // 到期計時先觸發，這時還讀不到
    await wait(450)
    expect(login()).toBeNull()
    restore()
    await wait(AUTH_READ_RETRY_MS)
    expect(loginShown).toBe(0)
    expect(home()?.textContent).toBe('22｜另一位｜employee')
    expect(storedSession()).toMatchObject({ token: 'tok-b2' })
    expect(readApiSession()?.token).toBe('tok-b2')
    expect(auth.sessionEnded).toBe(false)
    const { pathname, search, hash } = router.state.location
    expect(pathname + search + hash).toBe('/calendar?view=week#today')
  })

  it('補讀讀到共用存檔沒有可接續的登入：才當成登入逾時，記住原本的頁面', async () => {
    await signInAsBInPageOnly(400)
    const restore = otherTabSignsInWhileUnreadable(null)
    await wait(450)
    expect(login()).toBeNull()
    restore()
    await wait(AUTH_READ_RETRY_MS)
    expect(login()?.textContent).toBe('/calendar?view=week#today')
    expect(auth.sessionEnded).toBe(true)
  })

  it('API 先發現這個頁面的憑證到期：不取消補讀，讀得到後跟上其他分頁的新登入', async () => {
    await signInAsBInPageOnly(60_000)
    // 這個頁面的憑證已過到期時間，計時還沒觸發
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 120_000)
    const restore = otherTabSignsInWhileUnreadable(sessionOf(userB, 'tok-b2'))
    loginShown = 0
    await act(async () => {
      await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 401 })
    })
    expect(login()).toBeNull()
    restore()
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(loginShown).toBe(0)
    expect(home()?.textContent).toBe('22｜另一位｜employee')
    expect(readApiSession()?.token).toBe('tok-b2')
    expect(auth.sessionEnded).toBe(false)
  })

  it('補讀一直讀不到：補讀幾次後當成登入逾時，記住原本的頁面，共用存檔不動', async () => {
    await signInAsBInPageOnly(400)
    otherTabSignsInWhileUnreadable(sessionOf(userB, 'tok-b2'))
    await wait(450)
    expect(login()).toBeNull()
    await wait(AUTH_READ_RETRY_MS * (AUTH_INITIAL_READ_RETRIES + 1))
    expect(login()?.textContent).toBe('/calendar?view=week#today')
    expect(auth.sessionEnded).toBe(true)
    expect(storedSession()).toMatchObject({ token: 'tok-b2' })
  }, 10_000)
})

describe('登出時讀不到存檔，核對前重新整理', () => {
  /** 登入後讀不到共用存檔時按登出，還沒核對就重新整理；回傳恢復讀取的函式 */
  async function signOutUnreadableThenReload() {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('getItem', API_SESSION_KEY)
    await act(async () => auth.signOut())
    await reload('/calendar')
    expect(auth.userId).toBeNull()
    expect(storedSession()).toMatchObject({ token: 'tok' })
    return restore
  }

  it('重新整理後接著核對：讀得到後把登出的那一份憑證清掉', async () => {
    const restore = await signOutUnreadableThenReload()
    restore()
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.userId).toBeNull()
    expect(login()).not.toBeNull()
    expect(storedSession()).toBeNull()
    // 核對完了：再重新整理也不會重做一次（之後其他分頁以同一個帳號登入不會被清掉）
    await reload('/calendar')
    await fromOtherTab(API_SESSION_KEY, sessionOf(user, 'tok-later'))
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(storedSession()).toMatchObject({ token: 'tok-later' })
    expect(auth.userId).toBe(21)
  })

  it('讀得到後存檔已是同一位換發的新憑證：一併清除', async () => {
    const restore = await signOutUnreadableThenReload()
    realStorage.setItem(API_SESSION_KEY, sessionOf(user, 'tok-new'))
    restore()
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(storedSession()).toBeNull()
    expect(auth.userId).toBeNull()
  })

  it('讀得到後存檔已是另一位的憑證：不刪，這個頁面維持登出；對方只更新姓名也不會登入成對方', async () => {
    const restore = await signOutUnreadableThenReload()
    realStorage.setItem(API_SESSION_KEY, sessionOf(userB, 'tok-b'))
    restore()
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(storedSession()).toMatchObject({ token: 'tok-b' })
    expect(auth.userId).toBeNull()
    await reload('/calendar')
    await fromOtherTab(API_SESSION_KEY, sessionOf({ ...userB, name: '改名了' }, 'tok-b'))
    expect(auth.userId).toBeNull()
    expect(login()).not.toBeNull()
    expect(storedSession()).toMatchObject({ token: 'tok-b', user: { name: '改名了' } })
  })

  it('重新整理後在這個頁面重新登入：先前的核對作廢，不會把新的登入清掉', async () => {
    const restore = await signOutUnreadableThenReload()
    restore()
    await act(async () => {
      writeApiSession({ token: 'tok-again', expiresAt: Date.now() + 60_000, user })
      auth.signIn(21)
    })
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.userId).toBe(21)
    expect(storedSession()).toMatchObject({ token: 'tok-again' })
    // 再重新整理：登出的備註已隨登入消失，不會又被清掉
    await reload('/calendar')
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(home()).not.toBeNull()
    expect(storedSession()).toMatchObject({ token: 'tok-again' })
  })

  it('登出標記寫不進 sessionStorage（改記在 window.name）：重新整理後一樣接著核對', async () => {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('getItem', API_SESSION_KEY)
    const realSession = window.sessionStorage
    const blocked = new Proxy(realSession, {
      get(target, property) {
        if (property === 'setItem') {
          return () => {
            throw new DOMException('blocked', 'SecurityError')
          }
        }
        const value = Reflect.get(target, property)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
    const spy = vi.spyOn(window, 'sessionStorage', 'get').mockReturnValue(blocked)
    await act(async () => auth.signOut())
    // 備註只有員工 ID，沒有 token
    expect(window.name).toMatch(/^eip\.auth\.signedOut\.v1=1:\d+:p21$/)
    await reload('/calendar')
    restore()
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.userId).toBeNull()
    expect(storedSession()).toBeNull()
    expect(window.name).toMatch(/^eip\.auth\.signedOut\.v1=1:\d+$/)
    spy.mockRestore()
  })
})

describe('登出後留在共用存檔裡的憑證只是被更新（姓名、角色）', () => {
  /** 其他分頁向後端確認後更新同一份憑證的登入者資料：token 不變 */
  const renamedByOtherTab = (who: User, token: string) => fromOtherTab(API_SESSION_KEY, sessionOf({ ...who, name: '改名了' }, token))

  it('留下的是另一位的憑證：重新整理後對方更新姓名，這個頁面維持登出；真的新登入才跟上', async () => {
    signedIn()
    await mount('/calendar')
    // 其他分頁換成 B 登入，事件還沒送到就按登出
    localStorage.setItem(API_SESSION_KEY, sessionOf(userB, 'tok-b'))
    await act(async () => auth.signOut())
    expect(storedSession()).toMatchObject({ token: 'tok-b' })
    // 存下來的是雜湊值，不是 token
    expect(sessionStorage.getItem('eip.auth.signedOut.v1')).toMatch(/^1:\d+:l[0-9a-f]+$/)
    expect(sessionStorage.getItem('eip.auth.signedOut.v1')).not.toContain('tok-b')
    await reload('/calendar')
    expect(auth.userId).toBeNull()
    await renamedByOtherTab(userB, 'tok-b')
    expect(auth.userId).toBeNull()
    expect(login()).not.toBeNull()
    expect(storedSession()).toMatchObject({ token: 'tok-b', user: { id: 22 } })
    // 登出之後的新登入：照常跟上
    await fromOtherTab(API_SESSION_KEY, sessionOf(userB, 'tok-b2'))
    expect(auth.userId).toBe(22)
    expect(sessionStorage.getItem('eip.auth.signedOut.v1')).toMatch(/^0:\d+$/)
  })

  it('比對時讀不到存檔：先維持登出，讀得到後再比對', async () => {
    signedIn()
    await mount('/calendar')
    localStorage.setItem(API_SESSION_KEY, sessionOf(userB, 'tok-b'))
    await act(async () => auth.signOut())
    await reload('/calendar')
    const restore = breakStorage('getItem', API_SESSION_KEY)
    await act(async () => {
      realStorage.setItem(API_SESSION_KEY, sessionOf({ ...userB, name: '改名了' }, 'tok-b'))
      // storageArea 用這個頁面看到的 localStorage（讀取被擋的那一個）：AuthProvider 會確認事件來自 localStorage
      const event = new StorageEvent('storage', { key: API_SESSION_KEY })
      Object.defineProperty(event, 'storageArea', { value: window.localStorage })
      window.dispatchEvent(event)
    })
    expect(auth.userId).toBeNull()
    restore()
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.userId).toBeNull()
    expect(login()).not.toBeNull()
    // 登出之後的新登入：照常跟上
    await fromOtherTab(API_SESSION_KEY, sessionOf(userB, 'tok-b2'))
    expect(auth.userId).toBe(22)
  })

  it('憑證清不掉也改寫不了：之後它被更新，這個頁面維持登出（重新整理後也是）', async () => {
    signedIn()
    await mount('/calendar')
    const blocked = new Proxy(realStorage, {
      get(target, property) {
        if (property === 'removeItem' || property === 'setItem') {
          return (name: string, ...rest: string[]) => {
            if (name === API_SESSION_KEY) throw new DOMException('blocked', 'SecurityError')
            return (target[property] as (...args: string[]) => unknown).call(target, name, ...rest)
          }
        }
        const value = Reflect.get(target, property)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
    const spy = vi.spyOn(window, 'localStorage', 'get').mockReturnValue(blocked)
    await act(async () => auth.signOut())
    spy.mockRestore()
    expect(storedSession()).toMatchObject({ token: 'tok' })
    expect(auth.otherTabsMayStillBeSignedIn).toBe(true)
    await renamedByOtherTab(user, 'tok')
    expect(auth.userId).toBeNull()
    expect(login()).not.toBeNull()
    await reload('/calendar')
    await renamedByOtherTab(user, 'tok')
    expect(auth.userId).toBeNull()
    expect(login()).not.toBeNull()
  })

  it('登出的是只存在這個頁面的登入：共用存檔裡原有的憑證被更新，這個頁面維持登出（重新整理後也是）', async () => {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('setItem', API_SESSION_KEY)
    await act(async () => {
      writeApiSession({ token: 'tok-b', expiresAt: Date.now() + 60_000, user: userB })
      auth.signIn(22)
    })
    await wait(0)
    restore()
    await act(async () => auth.signOut())
    expect(storedSession()).toMatchObject({ token: 'tok', user: { id: 21 } })
    await renamedByOtherTab(user, 'tok')
    expect(auth.userId).toBeNull()
    expect(login()).not.toBeNull()
    await reload('/calendar')
    await renamedByOtherTab(user, 'tok')
    expect(auth.userId).toBeNull()
    // 登出之後的新登入：照常跟上
    await fromOtherTab(API_SESSION_KEY, sessionOf(user, 'tok-2'))
    expect(auth.userId).toBe(21)
  })
})

describe('API 請求只用這個分頁登入者的憑證', () => {
  /** 記下每次請求帶的 Authorization */
  function captureRequests(): string[] {
    const sent: string[] = []
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      sent.push((init?.headers as Record<string, string> | undefined)?.Authorization ?? '')
      return new Response(JSON.stringify({ message: 'ok', data: [] }), { status: 200 })
    })
    return sent
  }

  it('其他分頁換成另一位、事件還沒到：不用對方的憑證送出，回 401；之後這個頁面自己換成新的人', async () => {
    signedIn()
    await mount('/calendar')
    localStorage.setItem(API_SESSION_KEY, sessionOf(userB, 'tok-b'))
    const sent = captureRequests()
    await act(async () => {
      await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 401 })
    })
    expect(sent).toEqual([])
    expect(auth.sessionEnded).toBe(false)
    expect(storedSession()).toMatchObject({ token: 'tok-b' })
    // 沒有另外送事件：請求發現對不上時請同步流程處理
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.userId).toBe(22)
    await act(async () => {
      await authorizedRequest('/api/employees')
    })
    expect(sent).toContain('Bearer tok-b')
  })

  it('這個頁面登出後共用存檔留著另一位的憑證：不送出，回 401', async () => {
    signedIn()
    await mount('/calendar')
    localStorage.setItem(API_SESSION_KEY, sessionOf(userB, 'tok-b'))
    await act(async () => auth.signOut())
    const sent = captureRequests()
    await act(async () => {
      await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 401 })
    })
    expect(sent).toEqual([])
    expect(auth.userId).toBeNull()
    expect(storedSession()).toMatchObject({ token: 'tok-b' })
    // 重新整理後也一樣
    await reload('/calendar')
    await act(async () => {
      await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 401 })
    })
    expect(sent).toEqual([])
  })

  it('只在這個頁面登入的人登出後：不用共用存檔裡原本那位的憑證送出', async () => {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('setItem', API_SESSION_KEY)
    await act(async () => {
      writeApiSession({ token: 'tok-b', expiresAt: Date.now() + 60_000, user: userB })
      auth.signIn(22)
    })
    await wait(0)
    restore()
    const sent = captureRequests()
    // 登入期間用的是只存在這個頁面的那一份
    await act(async () => {
      await authorizedRequest('/api/employees')
    })
    expect(sent).toEqual(['Bearer tok-b'])
    await act(async () => auth.signOut())
    await act(async () => {
      await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 401 })
    })
    expect(sent).toEqual(['Bearer tok-b'])
    expect(storedSession()).toMatchObject({ token: 'tok' })
  })

  it('其他分頁以同一位換發了新憑證、事件還沒到：照常送出，用新的憑證', async () => {
    signedIn()
    await mount('/calendar')
    localStorage.setItem(API_SESSION_KEY, sessionOf(user, 'tok-2'))
    const sent = captureRequests()
    await act(async () => {
      await authorizedRequest('/api/employees')
    })
    expect(sent).toEqual(['Bearer tok-2'])
    expect(auth.userId).toBe(21)
  })
})

describe('登出後重新整理，暫時讀不到這個分頁的登出標記', () => {
  /** A 登出時共用存檔留著 B 的憑證；之後讀不到登出標記並重新整理。回傳恢復讀取的函式 */
  async function signedOutLeavingB() {
    signedIn()
    await mount('/calendar')
    localStorage.setItem(API_SESSION_KEY, sessionOf(userB, 'tok-b'))
    await act(async () => auth.signOut())
    expect(auth.userId).toBeNull()
    expect(storedSession()).toMatchObject({ token: 'tok-b' })
    expect(sessionStorage.getItem('eip.auth.signedOut.v1')).toMatch(/^1:\d+:l[0-9a-f]+$/)
    const restore = breakMarkerRead()
    await reload('/calendar')
    return restore
  }

  for (const blockedMs of [1000, 4000]) {
    it(`讀不到 ${blockedMs / 1000} 秒，期間對方只更新姓名：這個頁面一直維持登出，讀得到後也是；真的新登入才跟上`, async () => {
      const restore = await signedOutLeavingB()
      await fromOtherTab(API_SESSION_KEY, sessionOf({ ...userB, name: '改名了' }, 'tok-b'))
      await wait(blockedMs)
      // 讀不到的期間：維持登出，登入頁可以操作（不是空白等待），對方的憑證還在
      expect(auth.userId).toBeNull()
      expect(auth.checking).toBe(false)
      expect(login()).not.toBeNull()
      expect(storedSession()).toMatchObject({ token: 'tok-b', user: { name: '改名了' } })
      restore()
      await wait(AUTH_READ_RETRY_MS + 200)
      expect(auth.userId).toBeNull()
      expect(login()).not.toBeNull()
      expect(storedSession()).toMatchObject({ token: 'tok-b' })
      // 登出之後的新登入：照常跟上
      await fromOtherTab(API_SESSION_KEY, sessionOf(userB, 'tok-b2'))
      expect(auth.userId).toBe(22)
    }, 15_000)
  }

  it('讀不到的期間其他分頁真的重新登入：讀得到後跟上', async () => {
    const restore = await signedOutLeavingB()
    await fromOtherTab(API_SESSION_KEY, sessionOf(userB, 'tok-b2'))
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.userId).toBeNull()
    restore()
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.userId).toBe(22)
    expect(storedSession()).toMatchObject({ token: 'tok-b2' })
  })

  it('讀不到的期間在這個頁面登入：之後的補讀不會改掉這次的登入', async () => {
    const restore = await signedOutLeavingB()
    await fromOtherTab(API_SESSION_KEY, sessionOf({ ...userB, name: '改名了' }, 'tok-b'))
    await act(async () => {
      writeApiSession({ token: 'tok-again', expiresAt: Date.now() + 60_000, user })
      auth.signIn(21)
    })
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.userId).toBe(21)
    restore()
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.userId).toBe(21)
    expect(storedSession()).toMatchObject({ token: 'tok-again', user: { id: 21 } })
    // 登入後還停在登入頁（測試用的登入頁不會自己換頁）：進需登入的頁面看得到這次登入的人
    await act(async () => {
      await router.navigate('/calendar')
    })
    expect(home()?.textContent).toBe('21｜後端員工｜manager')
  })
})

describe('從往返快取還原的舊頁面，同分頁較新的頁面已登出', () => {
  const MARKER_KEY = 'eip.auth.signedOut.v1'
  const pageShow = () => act(async () => void window.dispatchEvent(new Event('pageshow')))

  it('採用較新的登出紀錄，不蓋掉它的備註：留下的憑證只被更新時維持登出', async () => {
    signedIn()
    await mount('/calendar')
    // 同分頁整頁導覽到新頁面，其他分頁換成 B 登入後，在新頁面登出（留下 B 的憑證）；再按上一頁還原這個舊頁面
    localStorage.setItem(API_SESSION_KEY, sessionOf(userB, 'tok-b'))
    const newer = `1:${Date.now() + 1000}:l${tokenFingerprint('tok-b')}`
    sessionStorage.setItem(MARKER_KEY, newer)
    await pageShow()
    expect(auth.userId).toBeNull()
    expect(sessionStorage.getItem(MARKER_KEY)).toBe(newer)
    await fromOtherTab(API_SESSION_KEY, sessionOf({ ...userB, name: '改名了' }, 'tok-b'))
    expect(auth.userId).toBeNull()
    expect(login()).not.toBeNull()
    expect(sessionStorage.getItem(MARKER_KEY)).toBe(newer)
    // 登出之後的新登入：照常跟上
    await fromOtherTab(API_SESSION_KEY, sessionOf(userB, 'tok-b2'))
    expect(auth.userId).toBe(22)
  })

  it('舊頁面自己也登出過（留下別份憑證）：以較新的登出紀錄為準', async () => {
    signedIn()
    await mount('/calendar')
    localStorage.setItem(API_SESSION_KEY, sessionOf(userB, 'tok-old'))
    await act(async () => auth.signOut())
    // 新頁面：B 以 tok-b 重新登入後又登出了別人（留下 tok-b）
    localStorage.setItem(API_SESSION_KEY, sessionOf(userB, 'tok-b'))
    const newer = `1:${Date.now() + 1000}:l${tokenFingerprint('tok-b')}`
    sessionStorage.setItem(MARKER_KEY, newer)
    await pageShow()
    await fromOtherTab(API_SESSION_KEY, sessionOf({ ...userB, name: '改名了' }, 'tok-b'))
    expect(auth.userId).toBeNull()
    expect(sessionStorage.getItem(MARKER_KEY)).toBe(newer)
  })
})

describe('只存在這個頁面的登入結束後，共用存檔裡原有的憑證只是被更新', () => {
  /** 共用存檔是 A（tok），B 在這個頁面登入但憑證寫不進存檔 */
  async function signInAsBInPageOnly(expiresIn = 60_000) {
    signedIn()
    await mount('/calendar')
    const restore = breakStorage('setItem', API_SESSION_KEY)
    await act(async () => {
      writeApiSession({ token: 'tok-b', expiresAt: Date.now() + expiresIn, user: userB })
      auth.signIn(22)
    })
    await wait(0)
    restore()
  }
  const renameA = () => fromOtherTab(API_SESSION_KEY, sessionOf({ ...user, name: '改名了' }, 'tok'))

  it('重新整理後：不會變成存檔裡的上一位；真的新登入才跟上', async () => {
    await signInAsBInPageOnly()
    await reload('/calendar')
    expect(auth.userId).toBeNull()
    await renameA()
    expect(auth.userId).toBeNull()
    expect(login()).not.toBeNull()
    expect(storedSession()).toMatchObject({ token: 'tok', user: { id: 21, name: '改名了' } })
    await fromOtherTab(API_SESSION_KEY, sessionOf(user, 'tok-2'))
    expect(auth.userId).toBe(21)
  })

  it('憑證到期後：維持登入逾時，不會變成存檔裡的上一位；真的新登入才跟上', async () => {
    await signInAsBInPageOnly(400)
    await wait(600)
    expect(auth.userId).toBeNull()
    expect(auth.sessionEnded).toBe(true)
    await renameA()
    expect(auth.userId).toBeNull()
    expect(auth.sessionEnded).toBe(true)
    expect(login()?.textContent).toBe('/calendar')
    // 到期後重新整理也一樣
    await reload('/calendar')
    await renameA()
    expect(auth.userId).toBeNull()
    await fromOtherTab(API_SESSION_KEY, sessionOf(user, 'tok-2'))
    expect(auth.userId).toBe(21)
  })

  it('到期前其他分頁剛登入、事件還沒到：到期後事件送到，照常跟上新的登入', async () => {
    await signInAsBInPageOnly(400)
    localStorage.setItem(API_SESSION_KEY, sessionOf(user, 'tok-2'))
    await wait(600)
    await act(async () => void window.dispatchEvent(new StorageEvent('storage', { key: API_SESSION_KEY, storageArea: localStorage })))
    expect(auth.userId).toBe(21)
  })
})

describe('未登入時呼叫 API', () => {
  it('讀不到存檔也是 401（不是「暫時讀不到」的 0），不送出請求', async () => {
    signedIn()
    await mount('/calendar')
    await act(async () => auth.signOut())
    const restore = breakStorage('getItem', API_SESSION_KEY)
    const fetched = vi.fn(async () => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetched)
    await act(async () => {
      await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 401 })
    })
    expect(fetched).not.toHaveBeenCalled()
    restore()
  })
})

describe('從往返快取還原的舊頁面，暫時讀不到較新的登出標記', () => {
  const MARKER_KEY = 'eip.auth.signedOut.v1'
  const pageShow = () => act(async () => void window.dispatchEvent(new Event('pageshow')))

  it('讀不到的期間留下的憑證只被更新：不登入成對方、不改寫登出標記；讀得到後維持登出，真的新登入才跟上', async () => {
    signedIn()
    await mount('/calendar')
    // 同分頁較新的頁面已登出，共用存檔留著 B 的憑證；按上一頁還原這個舊頁面時，登出標記暫時讀不到
    localStorage.setItem(API_SESSION_KEY, sessionOf(userB, 'tok-b'))
    const newer = `1:${Date.now() + 1000}:l${tokenFingerprint('tok-b')}`
    sessionStorage.setItem(MARKER_KEY, newer)
    const restore = breakMarkerRead()
    await pageShow()
    await fromOtherTab(API_SESSION_KEY, sessionOf({ ...userB, name: '改名了' }, 'tok-b'))
    expect(auth.userId).not.toBe(22)
    expect(home()).toBeNull()
    expect(realSession.getItem(MARKER_KEY)).toBe(newer)
    restore()
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.userId).toBeNull()
    expect(login()).not.toBeNull()
    expect(realSession.getItem(MARKER_KEY)).toBe(newer)
    expect(storedSession()).toMatchObject({ token: 'tok-b', user: { name: '改名了' } })
    // 登出之後的新登入：照常跟上
    await fromOtherTab(API_SESSION_KEY, sessionOf(userB, 'tok-b2'))
    expect(auth.userId).toBe(22)
  })

  it('舊頁面有還沒核對的登出、較新的頁面已用同一位重新登入：讀不到登出標記時不清掉新的憑證', async () => {
    signedIn()
    await mount('/calendar')
    const restoreRecord = breakStorage('getItem', API_SESSION_KEY)
    await act(async () => auth.signOut())
    expect(realSession.getItem(MARKER_KEY)).toMatch(/^1:\d+:p21$/)
    // 較新的頁面：同一位重新登入（新憑證、「未登出」的標記）；再按上一頁還原這個舊頁面，登出標記暫時讀不到
    realStorage.setItem(API_SESSION_KEY, sessionOf(user, 'tok-new'))
    const newer = `0:${Date.now() + 1000}`
    realSession.setItem(MARKER_KEY, newer)
    const restoreMarker = breakMarkerRead()
    await pageShow()
    restoreRecord()
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(storedSession()).toMatchObject({ token: 'tok-new' })
    expect(realSession.getItem(MARKER_KEY)).toBe(newer)
    restoreMarker()
    await wait(AUTH_READ_RETRY_MS + 200)
    // 讀得到後：舊頁面的登出作廢，跟上較新的登入（標記仍是「未登出」）
    expect(storedSession()).toMatchObject({ token: 'tok-new' })
    expect(realSession.getItem(MARKER_KEY)).toMatch(/^0:\d+$/)
    expect(auth.userId).toBe(21)
  })
})

describe('只存在這個頁面的登入，登入當下共用存檔讀寫都失敗', () => {
  /** 共用存檔是 A（tok）、這個分頁是登出狀態；B 在這個頁面登入，當下共用存檔讀不到也寫不進去。回傳恢復讀寫的函式 */
  async function signInAsBWhileBlocked() {
    signedIn()
    sessionStorage.setItem('eip.auth.signedOut.v1', '1:1')
    await mount('/login')
    expect(auth.userId).toBeNull()
    const restore = breakStorage(['getItem', 'setItem'], API_SESSION_KEY)
    await act(async () => {
      writeApiSession({ token: 'tok-b', expiresAt: Date.now() + 400, user: userB })
      auth.signIn(22)
      await router.navigate('/calendar')
    })
    await wait(0)
    expect(home()?.textContent).toBe('22｜另一位｜employee')
    return restore
  }
  const renameA = () => fromOtherTab(API_SESSION_KEY, sessionOf({ ...user, name: '改名了' }, 'tok'))
  async function staysTimedOutUntilNewSignIn() {
    await renameA()
    expect(auth.userId).toBeNull()
    expect(auth.sessionEnded).toBe(true)
    expect(login()?.textContent).toBe('/calendar')
    expect(storedSession()).toMatchObject({ token: 'tok', user: { id: 21, name: '改名了' } })
    // 真正換發的新憑證：照常跟上
    await fromOtherTab(API_SESSION_KEY, sessionOf(user, 'tok-2'))
    expect(auth.userId).toBe(21)
  }

  it('到期前恢復讀寫：到期後原有的憑證只被更新，維持登入逾時，不會變成存檔裡的上一位', async () => {
    const restore = await signInAsBWhileBlocked()
    restore()
    await wait(600)
    expect(auth.userId).toBeNull()
    expect(auth.sessionEnded).toBe(true)
    await staysTimedOutUntilNewSignIn()
  })

  it('到期時仍讀不到：待核對的紀錄帶到這次登出，讀得到後一樣維持登入逾時', async () => {
    const restore = await signInAsBWhileBlocked()
    await wait(600)
    expect(auth.userId).toBeNull()
    expect(auth.sessionEnded).toBe(true)
    expect(realSession.getItem('eip.auth.signedOut.v1')).toMatch(/^1:\d+:k$/)
    restore()
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(realSession.getItem('eip.auth.signedOut.v1')).toMatch(/^1:\d+:l[0-9a-f]+$/)
    await staysTimedOutUntilNewSignIn()
  })
})

describe('載入時讀不到登入憑證、還在補讀時呼叫 API', () => {
  it('讀取已恢復但這個頁面還沒確認登入者：不送出請求，回 0；確認後照常送出', async () => {
    signedIn()
    forgetApiSessionInPage()
    const restore = breakStorage('getItem', API_SESSION_KEY)
    await mount('/calendar')
    expect(auth.checking).toBe(true)
    restore()
    const sent: (string | undefined)[] = []
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      sent.push((init?.headers as Record<string, string> | undefined)?.Authorization)
      return new Response(JSON.stringify(meOf()), { status: 200 })
    })
    await act(async () => {
      await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 0 })
    })
    expect(sent).toEqual([])
    await wait(AUTH_READ_RETRY_MS + 100)
    expect(auth.userId).toBe(21)
    await act(async () => {
      await authorizedRequest('/api/employees')
    })
    expect(sent).toContain('Bearer tok')
  })
})

describe('往返快取還原後還沒對過登出標記，這個頁面的憑證先到期', () => {
  const MARKER_KEY = 'eip.auth.signedOut.v1'
  const pageShow = () => act(async () => void window.dispatchEvent(new Event('pageshow')))
  const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

  it.each([false, true])(
    '同分頁較新的頁面已登出並留下另一位的憑證（登出標記暫時讀不到：%s）：到期不蓋掉較新的登出標記，對方只更新姓名時維持登出',
    async (blocked) => {
      await mount('/login')
      vi.useFakeTimers()
      let restoreMarker = () => {}
      try {
        // A 只在這個頁面登入（憑證寫不進共用存檔），10 秒後到期
        const restoreWrite = breakStorage('setItem', API_SESSION_KEY)
        await act(async () => {
          writeApiSession({ token: 'tok', expiresAt: Date.now() + 10_000, user })
          auth.signIn(21)
          await router.navigate('/calendar')
        })
        await advance(0)
        restoreWrite()
        expect(home()?.textContent).toBe('21｜後端員工｜manager')
        expect(storedSession()).toBeNull()
        // 同分頁較新的頁面已登出，共用存檔留著 B 的憑證；再按上一頁還原這個舊頁面
        realStorage.setItem(API_SESSION_KEY, sessionOf(userB, 'tok-b'))
        const newer = `1:${Date.now() + 2000}:l${tokenFingerprint('tok-b')}`
        realSession.setItem(MARKER_KEY, newer)
        if (blocked) restoreMarker = breakMarkerRead()
        await pageShow()
        // 舊頁面的到期計時先觸發
        await advance(10_100)
        expect(realSession.getItem(MARKER_KEY)).toBe(newer)
        expect(auth.userId).toBeNull()
        expect(login()).not.toBeNull()
        const fetched = vi.fn(async () => new Response('{}', { status: 200 }))
        vi.stubGlobal('fetch', fetched)
        await act(async () => {
          await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 401 })
        })
        expect(fetched).not.toHaveBeenCalled()
        restoreMarker()
        restoreMarker = () => {}
        await advance(AUTH_READ_RETRY_MS + 120)
        expect(auth.userId).toBeNull()
        // 是較新的手動登出，不是登入逾時：不保留這個頁面原本的網址
        expect(auth.sessionEnded).toBe(false)
        expect(login()?.textContent).toBe('')
        // 對方只更新姓名（同一份 token 與到期時間）
        const b = JSON.parse(realStorage.getItem(API_SESSION_KEY)!) as { user: User }
        await fromOtherTab(API_SESSION_KEY, JSON.stringify({ ...b, user: { ...b.user, name: '改名了' } }))
        await advance(0)
        expect(auth.userId).toBeNull()
        expect(auth.sessionEnded).toBe(false)
        expect(login()?.textContent).toBe('')
        expect(realSession.getItem(MARKER_KEY)).toBe(newer)
        expect(storedSession()).toMatchObject({ token: 'tok-b', user: { id: 22, name: '改名了' } })
        // 真正的新憑證：照常跟上
        await fromOtherTab(API_SESSION_KEY, sessionOf(userB, 'tok-b2'))
        await advance(0)
        expect(auth.userId).toBe(22)
      } finally {
        restoreMarker()
        vi.useRealTimers()
      }
    },
  )

  it('沒有較新的登出：讀得到後完成登入逾時，共用存檔裡原有的憑證只被更新時維持登出', async () => {
    // 共用存檔是 A（tok）；B 只在這個頁面登入，400 毫秒後到期
    signedIn()
    await mount('/calendar')
    const restoreWrite = breakStorage('setItem', API_SESSION_KEY)
    await act(async () => {
      writeApiSession({ token: 'tok-b', expiresAt: Date.now() + 400, user: userB })
      auth.signIn(22)
    })
    await wait(0)
    restoreWrite()
    const own = realSession.getItem(MARKER_KEY)
    expect(own).toMatch(/^1:\d+:l[0-9a-f]+$/)
    const restoreMarker = breakMarkerRead()
    await pageShow()
    await wait(600)
    // 到期：先結束這個頁面的登入、登入頁可以操作，但還沒對過登出標記，不寫新的標記
    expect(auth.userId).toBeNull()
    expect(auth.sessionEnded).toBe(true)
    expect(login()?.textContent).toBe('/calendar')
    expect(realSession.getItem(MARKER_KEY)).toBe(own)
    restoreMarker()
    await wait(AUTH_READ_RETRY_MS + 200)
    await fromOtherTab(API_SESSION_KEY, sessionOf({ ...user, name: '改名了' }, 'tok'))
    expect(auth.userId).toBeNull()
    expect(auth.sessionEnded).toBe(true)
    expect(login()?.textContent).toBe('/calendar')
    expect(storedSession()).toMatchObject({ token: 'tok', user: { id: 21, name: '改名了' } })
    await fromOtherTab(API_SESSION_KEY, sessionOf(user, 'tok-2'))
    expect(auth.userId).toBe(21)
  })

  it('到期的是共用存檔裡的憑證：讀不到登出標記時不寫標記、不動存檔，讀得到後才完成登入逾時', async () => {
    signedIn({ expiresIn: 400 })
    await mount('/calendar')
    const restoreMarker = breakMarkerRead()
    await pageShow()
    await wait(600)
    expect(auth.userId).toBeNull()
    expect(auth.sessionEnded).toBe(true)
    expect(login()?.textContent).toBe('/calendar')
    expect(realSession.getItem(MARKER_KEY)).toBeNull()
    expect(storedSession()).toMatchObject({ token: 'tok' })
    restoreMarker()
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.userId).toBeNull()
    expect(auth.sessionEnded).toBe(true)
    expect(realSession.getItem(MARKER_KEY)).toMatch(/^1:\d+$/)
    expect(storedSession()).toBeNull()
  })

  it('讀不到的期間在這個頁面重新登入：之後的補讀不會改掉這次的登入', async () => {
    signedIn()
    await mount('/calendar')
    const restoreWrite = breakStorage('setItem', API_SESSION_KEY)
    await act(async () => {
      writeApiSession({ token: 'tok-b', expiresAt: Date.now() + 400, user: userB })
      auth.signIn(22)
    })
    await wait(0)
    restoreWrite()
    const restoreMarker = breakMarkerRead()
    await pageShow()
    await wait(600)
    expect(auth.userId).toBeNull()
    await act(async () => {
      writeApiSession({ token: 'tok-again', expiresAt: Date.now() + 60_000, user })
      auth.signIn(21)
    })
    restoreMarker()
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.userId).toBe(21)
    expect(auth.sessionEnded).toBe(false)
    expect(storedSession()).toMatchObject({ token: 'tok-again' })
  })
})

/** 共用存檔的憑證刪不掉也改寫不了；回傳還原的函式 */
function blockClear() {
  const blocked = new Proxy(realStorage, {
    get(target, property) {
      if (property === 'removeItem' || property === 'setItem') {
        return (name: string, ...rest: string[]) => {
          if (name === API_SESSION_KEY) throw new DOMException('blocked', 'SecurityError')
          return (target[property] as (...args: string[]) => unknown).call(target, name, ...rest)
        }
      }
      const value = Reflect.get(target, property)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  const spy = vi.spyOn(window, 'localStorage', 'get').mockReturnValue(blocked)
  return () => spy.mockRestore()
}

describe('複查 2995b07 的意見', () => {
  const MARKER_KEY = 'eip.auth.signedOut.v1'
  const pageShow = () => act(async () => void window.dispatchEvent(new Event('pageshow')))
  const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
  /** A 只在這個頁面登入（憑證寫不進共用存檔），停在 path */
  async function signInAsAInPageOnly(path: string, expiresIn: number) {
    const restoreWrite = breakStorage('setItem', API_SESSION_KEY)
    await act(async () => {
      writeApiSession({ token: 'tok', expiresAt: Date.now() + expiresIn, user })
      auth.signIn(21)
      await router.navigate(path)
    })
    return restoreWrite
  }

  it('andy P3：補讀確認是較新的手動登出後，登入頁不保留上一位的返回網址', async () => {
    await mount('/login')
    vi.useFakeTimers()
    let restoreMarker = () => {}
    try {
      const restoreWrite = await signInAsAInPageOnly('/calendar?view=week#today', 10_000)
      await advance(0)
      restoreWrite()
      expect(home()).not.toBeNull()
      realStorage.setItem(API_SESSION_KEY, sessionOf(userB, 'tok-b'))
      const newer = `1:${Date.now() + 2000}:l${tokenFingerprint('tok-b')}`
      realSession.setItem(MARKER_KEY, newer)
      restoreMarker = breakMarkerRead()
      await pageShow()
      await advance(10_100)
      expect(auth.userId).toBeNull()
      expect(login()?.textContent).toBe('/calendar?view=week#today')
      restoreMarker()
      restoreMarker = () => {}
      await advance(AUTH_READ_RETRY_MS + 120)
      expect(auth.userId).toBeNull()
      expect(auth.sessionEnded).toBe(false)
      expect(login()?.textContent).toBe('')
    } finally {
      restoreMarker()
      vi.useRealTimers()
    }
  })

  it('ke 1：後端回 401、憑證清不掉：那一份之後只被更新（姓名）時維持登出', async () => {
    signedIn()
    await mount('/calendar')
    const restore = blockClear()
    await act(async () => {
      await authorizedRequest('/api/employees').catch(() => {})
    })
    expect(auth.userId).toBeNull()
    expect(auth.sessionEnded).toBe(true)
    expect(storedSession()).toMatchObject({ token: 'tok' })
    restore()
    await fromOtherTab(API_SESSION_KEY, sessionOf({ ...user, name: '改名了' }, 'tok'))
    await wait(0)
    expect(auth.userId).toBeNull()
    expect(login()).not.toBeNull()
  })

  it('ke 2：頁面還原後還沒對過登出標記：不顯示需登入的頁面、不送出 API', async () => {
    await mount('/login')
    const restoreWrite = await signInAsAInPageOnly('/calendar', 60_000)
    await wait(0)
    restoreWrite()
    expect(home()).not.toBeNull()
    // 同分頁較新的頁面已登出；按上一頁還原這個舊頁面時，登出標記暫時讀不到
    realSession.setItem(MARKER_KEY, `1:${Date.now() + 2000}`)
    const restoreMarker = breakMarkerRead()
    await pageShow()
    const fetched = vi.fn(async () => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetched)
    await act(async () => {
      await authorizedRequest('/api/employees').catch(() => {})
    })
    expect(fetched).not.toHaveBeenCalled()
    expect(home()).toBeNull()
    restoreMarker()
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.userId).toBeNull()
    expect(login()).not.toBeNull()
  })

  it('ke 3：還沒對過登出標記時，同一位換發的新憑證也不拿來送出請求；讀得到後照常跟上', async () => {
    signedIn()
    await mount('/calendar')
    const restoreMarker = breakMarkerRead()
    await pageShow()
    // 其他分頁以同一位重新登入（tok-2）；這個頁面還沒對過登出標記，沒有跟上（採用的仍是 tok）
    await fromOtherTab(API_SESSION_KEY, sessionOf(user, 'tok-2'))
    const sent: (string | undefined)[] = []
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      sent.push((init?.headers as Record<string, string> | undefined)?.Authorization)
      return new Response(JSON.stringify(meOf()), { status: 200 })
    })
    await act(async () => {
      await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 0 })
    })
    expect(sent).toEqual([])
    expect(home()).toBeNull()
    expect(login()).toBeNull()
    restoreMarker()
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.userId).toBe(21)
    expect(auth.checking).toBe(false)
    expect(home()).not.toBeNull()
    await act(async () => {
      await authorizedRequest('/api/employees')
    })
    expect(sent).toContain('Bearer tok-2')
  })

  it('一直讀不到登出標記（共用存檔的登入）：補讀幾次後先顯示登入頁，共用存檔與標記不動；讀得到後同一位直接恢復、回到原本的頁面', async () => {
    signedIn()
    await mount('/calendar?view=week#today')
    vi.useFakeTimers()
    let restoreMarker = () => {}
    try {
      restoreMarker = breakMarkerRead()
      await pageShow()
      expect(auth.checking).toBe(true)
      expect(home()).toBeNull()
      expect(login()).toBeNull()
      await advance(AUTH_READ_RETRY_MS * AUTH_INITIAL_READ_RETRIES + 100)
      expect(auth.userId).toBeNull()
      expect(auth.checking).toBe(false)
      expect(auth.sessionEnded).toBe(true)
      expect(login()?.textContent).toBe('/calendar?view=week#today')
      expect(storedSession()).toMatchObject({ token: 'tok' })
      expect(realSession.getItem(MARKER_KEY)).toBeNull()
      restoreMarker()
      restoreMarker = () => {}
      await advance(AUTH_READ_RETRY_MS + 120)
      expect(auth.userId).toBe(21)
      expect(auth.sessionEnded).toBe(false)
      expect(login()?.textContent).toBe('/calendar?view=week#today')
      expect(storedSession()).toMatchObject({ token: 'tok' })
    } finally {
      restoreMarker()
      vi.useRealTimers()
    }
  })

  it('一直讀不到登出標記，讀得到後發現較新的頁面已換人登入：跟上新的登入者，不帶上一位原本的頁面', async () => {
    signedIn()
    await mount('/calendar?view=week#today')
    vi.useFakeTimers()
    let restoreMarker = () => {}
    try {
      // 同分頁較新的頁面換成 B 登入（「未登出」的標記）；再按上一頁還原這個舊頁面
      realStorage.setItem(API_SESSION_KEY, sessionOf(userB, 'tok-b'))
      realSession.setItem(MARKER_KEY, `0:${Date.now() + 2000}`)
      restoreMarker = breakMarkerRead()
      await pageShow()
      await advance(AUTH_READ_RETRY_MS * AUTH_INITIAL_READ_RETRIES + 100)
      expect(auth.userId).toBeNull()
      expect(login()?.textContent).toBe('/calendar?view=week#today')
      restoreMarker()
      restoreMarker = () => {}
      await advance(AUTH_READ_RETRY_MS + 120)
      expect(auth.userId).toBe(22)
      expect(auth.sessionEnded).toBe(false)
      expect(login()?.textContent).toBe('')
      expect(storedSession()).toMatchObject({ token: 'tok-b' })
    } finally {
      restoreMarker()
      vi.useRealTimers()
    }
  })

  it('確定是登入逾時（沒有較新的登出）：完整保留原本的頁面', async () => {
    signedIn({ expiresIn: 400 })
    await mount('/calendar?view=week#today')
    const restoreMarker = breakMarkerRead()
    await pageShow()
    await wait(600)
    restoreMarker()
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.userId).toBeNull()
    expect(auth.sessionEnded).toBe(true)
    expect(login()?.textContent).toBe('/calendar?view=week#today')
  })
})

describe('複查 cfac619 的意見', () => {
  const MARKER_KEY = 'eip.auth.signedOut.v1'
  const pageShow = () => act(async () => void window.dispatchEvent(new Event('pageshow')))
  const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
  /** A 只在這個頁面登入（憑證 tok 寫不進共用存檔），停在 path */
  async function signInAsAInPageOnly(path: string, expiresIn: number) {
    const restoreWrite = breakStorage('setItem', API_SESSION_KEY)
    await act(async () => {
      writeApiSession({ token: 'tok', expiresAt: Date.now() + expiresIn, user })
      auth.signIn(21)
      await router.navigate(path)
    })
    await wait(0)
    restoreWrite()
    expect(home()).not.toBeNull()
  }

  it('ke 1：登出標記恢復讀取後、補讀之前先收到留下的憑證被更新：舊頁面不重新顯示、不送出 API', async () => {
    await mount('/login')
    await signInAsAInPageOnly('/calendar', 60_000)
    // 同分頁較新的頁面已登出，共用存檔留著 B 的憑證；按上一頁還原這個舊頁面時，登出標記暫時讀不到
    realStorage.setItem(API_SESSION_KEY, sessionOf(userB, 'tok-b'))
    const newer = `1:${Date.now() + 2000}:l${tokenFingerprint('tok-b')}`
    realSession.setItem(MARKER_KEY, newer)
    const restoreMarker = breakMarkerRead()
    await pageShow()
    expect(home()).toBeNull()
    restoreMarker()
    // 補讀（1 秒後）還沒執行，B 的憑證先被更新（只改姓名）
    await fromOtherTab(API_SESSION_KEY, sessionOf({ ...userB, name: '改名了' }, 'tok-b'))
    expect(auth.userId).toBeNull()
    expect(home()).toBeNull()
    expect(login()).not.toBeNull()
    const fetched = vi.fn(async () => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetched)
    await act(async () => {
      await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 401 })
    })
    expect(fetched).not.toHaveBeenCalled()
    expect(realSession.getItem(MARKER_KEY)).toBe(newer)
  })

  it('ke 2：只存在這個頁面的登入，被同分頁較新頁面的同帳號登入取代：還原後改用共用存檔的新憑證', async () => {
    await mount('/login')
    await signInAsAInPageOnly('/calendar', 400)
    // 同分頁較新的頁面以同一位登入成功（新憑證存進共用存檔、「未登出」的標記）；再按上一頁還原這個舊頁面
    realStorage.setItem(API_SESSION_KEY, sessionOf(user, 'tok-new'))
    realSession.setItem(MARKER_KEY, `0:${Date.now() + 2000}`)
    await pageShow()
    expect(auth.userId).toBe(21)
    const sent: (string | undefined)[] = []
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      sent.push((init?.headers as Record<string, string> | undefined)?.Authorization)
      return new Response(JSON.stringify(meOf()), { status: 200 })
    })
    await act(async () => {
      await authorizedRequest('/api/employees')
    })
    expect(sent).toEqual(['Bearer tok-new'])
    // 舊憑證到期（400 毫秒）不會把這個頁面登出
    await wait(600)
    expect(auth.userId).toBe(21)
    expect(auth.sessionEnded).toBe(false)
    expect(home()).not.toBeNull()
  })

  it('ke 3：作廢的返回網址在重新整理登入頁後（頁面記憶體清空、路由狀態還在）仍不採用', async () => {
    await mount('/login')
    await signInAsAInPageOnly('/calendar?view=week#today', 10_000)
    vi.useFakeTimers()
    let restoreMarker = () => {}
    try {
      realStorage.setItem(API_SESSION_KEY, sessionOf(userB, 'tok-b'))
      realSession.setItem(MARKER_KEY, `1:${Date.now() + 2000}:l${tokenFingerprint('tok-b')}`)
      restoreMarker = breakMarkerRead()
      await pageShow()
      await advance(10_100)
      restoreMarker()
      restoreMarker = () => {}
      await advance(AUTH_READ_RETRY_MS + 120)
      expect(login()?.textContent).toBe('')
      const state = router.state.location.state as { from?: unknown }
      expect(state.from).toMatchObject({ path: '/calendar?view=week#today' })
      // 重新整理：記在頁面裡的識別值都沒了，瀏覽器保留的路由狀態還在
      forgetSignInRedirects()
      expect(safeRedirectTarget(state)).toBe('/')
    } finally {
      restoreMarker()
      vi.useRealTimers()
    }
  })

  // 登入模組換頁時只原樣轉交 from：忘記密碼 →「返回登入」是 { from }，強制改密碼是 { ticket, from }，最後以 { from } 判斷導向
  const forwarded = () => {
    const from = (router.state.location.state as { from?: unknown } | null)?.from
    return [{ from }, { ticket: 't', from }]
  }

  it('andy P3：確認是較新的登出後，只轉交 from 的換頁（忘記密碼、強制改密碼）也不帶回上一位的網址；補讀完成前就轉交的也一樣', async () => {
    await mount('/login')
    await signInAsAInPageOnly('/calendar?view=week#today', 10_000)
    vi.useFakeTimers()
    let restoreMarker = () => {}
    try {
      realStorage.setItem(API_SESSION_KEY, sessionOf(userB, 'tok-b'))
      realSession.setItem(MARKER_KEY, `1:${Date.now() + 2000}:l${tokenFingerprint('tok-b')}`)
      restoreMarker = breakMarkerRead()
      await pageShow()
      await advance(10_100)
      // 補讀完成前先換頁：這時還在等確認，轉交出去的 from 暫時照常
      const early = forwarded()
      for (const state of early) expect(safeRedirectTarget(state)).toBe('/calendar?view=week#today')
      restoreMarker()
      restoreMarker = () => {}
      await advance(AUTH_READ_RETRY_MS + 120)
      expect(auth.userId).toBeNull()
      expect(auth.sessionEnded).toBe(false)
      expect(safeRedirectTarget(router.state.location.state)).toBe('/')
      for (const state of [...early, ...forwarded()]) expect(safeRedirectTarget(state)).toBe('/')
      // 重新整理後也一樣
      forgetSignInRedirects()
      for (const state of [...early, ...forwarded()]) expect(safeRedirectTarget(state)).toBe('/')
    } finally {
      restoreMarker()
      vi.useRealTimers()
    }
  })

  it('確定是登入逾時：轉交出去的 from 也完整保留原本的頁面', async () => {
    signedIn({ expiresIn: 400 })
    await mount('/calendar?view=week#today')
    const restoreMarker = breakMarkerRead()
    await pageShow()
    await wait(600)
    restoreMarker()
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.sessionEnded).toBe(true)
    expect(login()?.textContent).toBe('/calendar?view=week#today')
    for (const state of forwarded()) expect(safeRedirectTarget(state)).toBe('/calendar?view=week#today')
  })

  it.each([
    // 測試用的後端只認得 tok-b 是 B（其他 token 的 /api/auth/me 都回 A）
    ['同帳號', user, 'tok-new'],
    ['另一位', userB, 'tok-b'],
  ])(
    '只存在這個頁面的憑證在還原前就到期，同分頁較新的頁面已用%s登入：不當成登入逾時，改用共用存檔的新憑證',
    async (_label, next, token) => {
      await mount('/login')
      await signInAsAInPageOnly('/calendar', 60_000)
      // 頁面在往返快取裡的期間：舊憑證到期，同分頁較新的頁面以同一位登入成功（新憑證、「未登出」的標記）
      const later = Date.now() + 120_000
      vi.spyOn(Date, 'now').mockReturnValue(later)
      realStorage.setItem(API_SESSION_KEY, JSON.stringify({ token, expiresAt: later + 60_000, user: next }))
      const newer = `0:${later}`
      realSession.setItem(MARKER_KEY, newer)
      await pageShow()
      await wait(0)
      expect(auth.userId).toBe(next.id)
      expect(auth.sessionEnded).toBe(false)
      expect(home()?.textContent).toContain(`${next.id}｜`)
      expect(login()).toBeNull()
      expect(realSession.getItem(MARKER_KEY)).toMatch(/^0:\d+$/)
      expect(storedSession()).toMatchObject({ token, user: { id: next.id } })
      const sent: (string | undefined)[] = []
      vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
        sent.push((init?.headers as Record<string, string> | undefined)?.Authorization)
        return new Response(JSON.stringify(meOf()), { status: 200 })
      })
      await act(async () => {
        await authorizedRequest('/api/employees')
      })
      expect(sent).toEqual([`Bearer ${token}`])
    },
  )

  it.each([false, true])('補讀登出標記前，另一位在這個頁面登入（標記已恢復可讀：%s）：不帶上一位原本的頁面', async (readable) => {
    await mount('/login')
    await signInAsAInPageOnly('/calendar?view=week#today', 60_000)
    vi.useFakeTimers()
    let restoreMarker = () => {}
    try {
      // 同分頁較新的頁面已手動登出；還原這個舊頁面時登出標記讀不到，補讀 3 次後先顯示登入頁
      realSession.setItem(MARKER_KEY, `1:${Date.now() + 2000}`)
      restoreMarker = breakMarkerRead()
      await pageShow()
      await advance(AUTH_READ_RETRY_MS * AUTH_INITIAL_READ_RETRIES + 100)
      expect(auth.userId).toBeNull()
      const state = router.state.location.state
      expect(safeRedirectTarget(state)).toBe('/calendar?view=week#today')
      if (readable) {
        restoreMarker()
        restoreMarker = () => {}
      }
      // 下一次補讀之前，B 在這個頁面登入
      await act(async () => {
        writeApiSession({ token: 'tok-b', expiresAt: Date.now() + 60_000, user: userB })
        auth.signIn(22)
      })
      expect(auth.userId).toBe(22)
      expect(safeRedirectTarget(state)).toBe('/')
      await advance(AUTH_READ_RETRY_MS + 120)
      expect(auth.userId).toBe(22)
      expect(safeRedirectTarget(state)).toBe('/')
    } finally {
      restoreMarker()
      vi.useRealTimers()
    }
  })

  it('還沒確認的登入逾時，同一位在這個頁面重新登入：回到完整的原本頁面', async () => {
    signedIn({ expiresIn: 400 })
    await mount('/calendar?view=week#today')
    const restoreMarker = breakMarkerRead()
    await pageShow()
    await wait(600)
    expect(auth.userId).toBeNull()
    const state = router.state.location.state
    await act(async () => {
      writeApiSession({ token: 'tok-again', expiresAt: Date.now() + 60_000, user })
      auth.signIn(21)
    })
    expect(auth.userId).toBe(21)
    expect(safeRedirectTarget(state)).toBe('/calendar?view=week#today')
    restoreMarker()
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.userId).toBe(21)
    expect(safeRedirectTarget(state)).toBe('/calendar?view=week#today')
  })
})

describe('複查 3a07280 的意見：只存在這個頁面的登入被較新頁面換人登入取代，還原時共用憑證暫時讀不到', () => {
  const MARKER_KEY = 'eip.auth.signedOut.v1'
  const pageShow = () => act(async () => void window.dispatchEvent(new Event('pageshow')))

  it.each([
    { name: '清不掉（留在共用存檔與這個頁面的快取）、本頁憑證已到期', stuck: true, expired: true },
    { name: '清不掉（留在共用存檔與這個頁面的快取）、本頁憑證仍有效', stuck: true, expired: false },
    { name: '成功清除、本頁憑證已到期', stuck: false, expired: true },
    { name: '成功清除、本頁憑證仍有效', stuck: false, expired: false },
  ])('先前登出時 A 的憑證$name：補讀前不顯示頁面、不送出 API，補讀後改成 B', async ({ stuck, expired }) => {
    // A 以共用憑證 tok-first 登入後登出
    signedIn({ token: 'tok-first', expiresIn: 300_000 })
    await mount('/calendar')
    const restoreClear = stuck ? blockClear() : () => {}
    await act(async () => auth.signOut())
    restoreClear()
    expect(login()).not.toBeNull()
    expect(auth.userId).toBeNull()
    if (stuck) expect(storedSession()).toMatchObject({ token: 'tok-first' })
    else expect(storedSession()).toBeNull()
    // A 再登入一次，這次的憑證只存在這個頁面
    const restoreWrite = breakStorage('setItem', API_SESSION_KEY)
    await act(async () => {
      writeApiSession({ token: 'tok', expiresAt: Date.now() + 60_000, user })
      auth.signIn(21)
      await router.navigate('/calendar')
    })
    await wait(0)
    restoreWrite()
    expect(home()?.textContent).toContain('21｜')
    // 頁面在往返快取裡的期間：同分頁較新的頁面換成 B 登入（「未登出」的標記）
    const now = Date.now() + (expired ? 120_000 : 0)
    vi.spyOn(Date, 'now').mockReturnValue(now)
    realStorage.setItem(API_SESSION_KEY, JSON.stringify({ token: 'tok-b', expiresAt: now + 60_000, user: userB }))
    realSession.setItem(MARKER_KEY, `0:${now + 5000}`)
    // 還原時登出標記讀得到，共用憑證暫時讀不到
    const restoreRead = breakStorage('getItem', API_SESSION_KEY)
    const sent: (string | undefined)[] = []
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      sent.push((init?.headers as Record<string, string> | undefined)?.Authorization)
      return new Response(JSON.stringify(meOfB), { status: 200 })
    })
    await pageShow()
    // 恢復讀取、下一次補讀之前
    expect(home()).toBeNull()
    await act(async () => {
      await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 0 })
    })
    expect(sent).toEqual([])
    restoreRead()
    expect(home()).toBeNull()
    await act(async () => {
      await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 0 })
    })
    expect(sent).toEqual([])
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.userId).toBe(22)
    expect(auth.sessionEnded).toBe(false)
    expect(home()?.textContent).toContain('22｜')
    sent.length = 0
    await act(async () => {
      await authorizedRequest('/api/employees')
    })
    expect(sent).toEqual(['Bearer tok-b'])
    expect(storedSession()).toMatchObject({ token: 'tok-b', user: { id: 22 } })
    expect(realSession.getItem(MARKER_KEY)).toMatch(/^0:\d+$/)
  })

  /** A 以共用憑證 tok-first 登入（留在這個頁面的快取）；同分頁較新的頁面換成 B 登入；還原時共用憑證讀不到。回傳恢復讀取的函式 */
  async function restoreWhileSharedUnreadable() {
    signedIn({ token: 'tok-first', expiresIn: 300_000 })
    await mount('/calendar?view=week#today')
    realStorage.setItem(API_SESSION_KEY, sessionOf(userB, 'tok-b'))
    realSession.setItem(MARKER_KEY, `0:${Date.now() + 5000}`)
    const restoreRead = breakStorage('getItem', API_SESSION_KEY)
    await pageShow()
    expect(auth.checking).toBe(true)
    expect(home()).toBeNull()
    return restoreRead
  }

  it('共用存檔的登入也一樣；等待期間先收到 storage 事件：讀不到時繼續等，讀得到就直接改成 B', async () => {
    const restoreRead = await restoreWhileSharedUnreadable()
    await act(async () => void window.dispatchEvent(new StorageEvent('storage', { key: API_SESSION_KEY, storageArea: realStorage })))
    expect(auth.checking).toBe(true)
    expect(home()).toBeNull()
    await act(async () => {
      await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 0 })
    })
    restoreRead()
    await act(async () => void window.dispatchEvent(new StorageEvent('storage', { key: API_SESSION_KEY, storageArea: realStorage })))
    await wait(0)
    expect(auth.userId).toBe(22)
    expect(auth.checking).toBe(false)
    expect(home()?.textContent).toContain('22｜')
  })

  it('共用憑證一直讀不到：補讀幾次後先顯示登入頁，共用存檔與標記不動；讀得到後改成 B，不帶 A 原本的頁面', async () => {
    const restoreRead = await restoreWhileSharedUnreadable()
    await wait(AUTH_READ_RETRY_MS * AUTH_INITIAL_READ_RETRIES + 200)
    expect(auth.userId).toBeNull()
    expect(auth.checking).toBe(false)
    expect(login()?.textContent).toBe('/calendar?view=week#today')
    expect(storedSession()).toMatchObject({ token: 'tok-b' })
    expect(realSession.getItem(MARKER_KEY)).toMatch(/^0:\d+$/)
    restoreRead()
    await wait(AUTH_READ_RETRY_MS + 200)
    expect(auth.userId).toBe(22)
    expect(auth.sessionEnded).toBe(false)
    expect(login()?.textContent).toBe('')
    expect(storedSession()).toMatchObject({ token: 'tok-b' })
  }, 10_000)
})
