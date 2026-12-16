// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUTH_READ_RETRY_MS, AUTH_STORAGE_KEY, AuthProvider } from './AuthProvider'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { DevRoleSwitcher } from '../components/DevRoleSwitcher'
import { useAuth, type AuthContextValue } from './authContext'
import { useCurrentUser } from './currentUserContext'
import { RequireAuth } from './RequireAuth'
import { clearSignOutWindowName, forgetSignOutInPage, writeMarkerFromAnotherPage } from './signOutMarker'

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
  sessionStorage.clear()
  localStorage.clear()
  forgetSignOutInPage()
  clearSignOutWindowName()
})

/** 模擬重新整理：卸載畫面並清掉只記在目前頁面的狀態（sessionStorage、localStorage 保留） */
function reload() {
  act(() => root?.unmount())
  forgetSignOutInPage()
}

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

/** 模擬另一個分頁改了登入者：寫入 localStorage 並送出 storage 事件 */
async function changeInOtherTab(value: string | null) {
  if (value === null) localStorage.removeItem(AUTH_STORAGE_KEY)
  else localStorage.setItem(AUTH_STORAGE_KEY, value)
  await act(async () => {
    window.dispatchEvent(new StorageEvent('storage', { key: AUTH_STORAGE_KEY, newValue: value, storageArea: window.localStorage }))
  })
}

describe('Sign-in state follows other tabs', () => {
  it('其他分頁換人登入或登出時，這個分頁跟著更新', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    const auth = await mountAuth()
    expect(auth().userId).toBe(9)
    await changeInOtherTab('1')
    expect(auth().userId).toBe(1)
    await changeInOtherTab(null)
    expect(auth().userId).toBeNull()
  })

  it('舊分頁跟著換人後再按登出，登出的是目前的登入者，其他分頁也一起登出', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    const auth = await mountAuth()
    await changeInOtherTab('1')
    await act(async () => auth().signOut())
    expect(auth().userId).toBeNull()
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
  })

  it('其他鍵的 storage 事件不影響登入狀態', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    const auth = await mountAuth()
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'eip.files.v1', newValue: '{}' }))
    })
    expect(auth().userId).toBe(9)
  })
})

describe('Pages visited after signing out are not remembered', () => {
  it('在這個分頁登出後，上一頁回到需登入頁面 → /login 但不記住原頁', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    const router = await mountGuarded('/files')
    await act(async () => latest!.signOut())
    expect(router.state.location.pathname).toBe('/login')
    expect(router.state.location.state).toBeNull()
  })

  it('其他分頁登出時，這個分頁導到 /login 也不記住原頁', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    const router = await mountGuarded('/files')
    await changeInOtherTab(null)
    expect(router.state.location.pathname).toBe('/login')
    expect(router.state.location.state).toBeNull()
  })

  it('重新整理後仍記得這個分頁已登出', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    await mountGuarded('/files')
    await act(async () => latest!.signOut())
    reload()
    const router = await mountGuarded('/files')
    expect(router.state.location.state).toBeNull()
  })

  it('再次登入後清掉標記，之後未登入時又會記住原頁', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    await mountGuarded('/files')
    await act(async () => latest!.signOut())
    await act(async () => latest!.signIn(1))
    reload()
    // 登入狀態在別處被清掉（不是在這個分頁登出），例如登入資料過期
    localStorage.removeItem(AUTH_STORAGE_KEY)
    const router = await mountGuarded('/files?folder=3')
    expect(router.state.location.state).toEqual({ from: '/files?folder=3' })
  })
})

describe('Signing out holds when the stored sign-in cannot be removed', () => {
  /** 瀏覽器拒絕刪除 localStorage 的登入存檔；sessionStorage 正常 */
  function failRemovingSignIn() {
    const real = window.localStorage
    const failing = {
      getItem: (key: string) => real.getItem(key),
      setItem: (key: string, value: string) => real.setItem(key, value),
      removeItem: (key: string) => {
        if (key === AUTH_STORAGE_KEY) throw new Error('blocked')
        real.removeItem(key)
      },
      clear: () => real.clear(),
      key: (index: number) => real.key(index),
      get length() {
        return real.length
      },
    }
    vi.spyOn(window, 'localStorage', 'get').mockReturnValue(failing)
  }

  it('登出時刪除存檔失敗，重新整理（含載入時的 pageshow）後仍是未登入', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    failRemovingSignIn()
    const auth = await mountAuth()
    await act(async () => auth().signOut())
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBe('')
    reload()

    const reloaded = await mountAuth()
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(reloaded().userId).toBeNull()
  })

  it('需登入頁面重新整理後導到 /login，不記住原頁', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    failRemovingSignIn()
    await mountGuarded('/files')
    await act(async () => latest!.signOut())
    reload()
    const router = await mountGuarded('/files')
    expect(router.state.location.pathname).toBe('/login')
    expect(router.state.location.state).toBeNull()
  })

  it('之後其他分頁登入時，這個分頁跟著登入', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    failRemovingSignIn()
    const auth = await mountAuth()
    await act(async () => auth().signOut())
    await changeInOtherTab('1')
    expect(auth().userId).toBe(1)
  })

  it('刪不掉時改寫成空值：其他開著的分頁跟著登出，新開的分頁也是未登入', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    failRemovingSignIn()
    const auth = await mountAuth()
    await act(async () => auth().signOut())
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBe('')

    // 其他開著的分頁（自己的 sessionStorage 沒有登出標記，登出前讀到 9）收到 storage 事件
    reload()
    sessionStorage.clear()
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    const otherTab = await mountAuth()
    expect(otherTab().userId).toBe(9)
    await changeInOtherTab('')
    expect(otherTab().userId).toBeNull()

    // 新開的分頁：沒有登出標記，只讀得到改寫後的存檔
    reload()
    sessionStorage.clear()
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBe('')
    expect((await mountAuth())().userId).toBeNull()
  })
})

describe('Signing out warns when other tabs may still be signed in', () => {
  /** 瀏覽器拒絕刪除、也拒絕改寫 localStorage 的登入存檔，但讀得到；sessionStorage 正常 */
  function failClearingSignIn() {
    const real = window.localStorage
    const failing = {
      getItem: (key: string) => real.getItem(key),
      setItem: (key: string, value: string) => {
        if (key === AUTH_STORAGE_KEY) throw new Error('blocked')
        real.setItem(key, value)
      },
      removeItem: (key: string) => {
        if (key === AUTH_STORAGE_KEY) throw new Error('blocked')
        real.removeItem(key)
      },
      clear: () => real.clear(),
      key: (index: number) => real.key(index),
      get length() {
        return real.length
      },
    }
    vi.spyOn(window, 'localStorage', 'get').mockReturnValue(failing)
  }

  it('刪除與改寫空值都失敗：這個分頁登出並提示其他分頁可能仍登入，重新整理後仍提示', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    failClearingSignIn()
    const auth = await mountAuth()
    expect(auth().otherTabsMayStillBeSignedIn).toBe(false)

    await act(async () => auth().signOut())
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBe('9')
    expect(auth().userId).toBeNull()
    expect(auth().otherTabsMayStillBeSignedIn).toBe(true)

    reload()
    const reloaded = await mountAuth()
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(reloaded().userId).toBeNull()
    expect(reloaded().otherTabsMayStillBeSignedIn).toBe(true)
  })

  it('之後其他分頁登出或登入、或在這個分頁再登入時，不再提示', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    failClearingSignIn()
    const auth = await mountAuth()
    await act(async () => auth().signOut())
    expect(auth().otherTabsMayStillBeSignedIn).toBe(true)

    // 其他分頁改得動共用紀錄（例如在那邊登出）
    vi.restoreAllMocks()
    await changeInOtherTab(null)
    expect(auth().otherTabsMayStillBeSignedIn).toBe(false)

    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    failClearingSignIn()
    await act(async () => auth().signOut())
    expect(auth().otherTabsMayStillBeSignedIn).toBe(true)
    vi.restoreAllMocks()
    await changeInOtherTab('1')
    expect(auth().userId).toBe(1)
    expect(auth().otherTabsMayStillBeSignedIn).toBe(false)

    failClearingSignIn()
    await act(async () => auth().signOut())
    expect(auth().otherTabsMayStillBeSignedIn).toBe(true)
    vi.restoreAllMocks()
    await act(async () => auth().signIn(2))
    expect(auth().otherTabsMayStillBeSignedIn).toBe(false)
  })

  it('一般登出、只刪不掉（改寫空值成功）、整個本機儲存被封鎖時都不提示', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    const normal = await mountAuth()
    await act(async () => normal().signOut())
    expect(normal().otherTabsMayStillBeSignedIn).toBe(false)

    reload()
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    const real = window.localStorage
    vi.spyOn(window, 'localStorage', 'get').mockReturnValue({
      ...real,
      getItem: (key: string) => real.getItem(key),
      setItem: (key: string, value: string) => real.setItem(key, value),
      removeItem: () => {
        throw new Error('blocked')
      },
    })
    const removeFails = await mountAuth()
    await act(async () => removeFails().signOut())
    expect(removeFails().otherTabsMayStillBeSignedIn).toBe(false)

    reload()
    vi.restoreAllMocks()
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('blocked')
    })
    const blocked = await mountAuth()
    await act(async () => blocked().signIn(2))
    await act(async () => blocked().signOut())
    expect(blocked().otherTabsMayStillBeSignedIn).toBe(false)
  })
})

/**
 * 瀏覽器拒絕登出標記的某些寫入，其他照常：
 * - 'signOut'：寫不進「已登出」
 * - 'signIn'：寫不進「未登出」（刪除舊標記仍可以）
 */
function failSignOutMarker(failing: 'signOut' | 'signIn') {
  const real = window.sessionStorage
  const rejectedPrefix = failing === 'signOut' ? '1' : '0'
  const storage = {
    getItem: (key: string) => real.getItem(key),
    setItem: (key: string, value: string) => {
      if (key === 'eip.auth.signedOut.v1' && value.startsWith(rejectedPrefix)) throw new Error('blocked')
      real.setItem(key, value)
    },
    removeItem: (key: string) => real.removeItem(key),
    clear: () => real.clear(),
    key: (index: number) => real.key(index),
    get length() {
      return real.length
    },
  }
  vi.spyOn(window, 'sessionStorage', 'get').mockReturnValue(storage)
}

describe('Sign-out marker holds when the browser rejects one operation', () => {
  it('寫不進登出標記時，登出後按上一頁回到需登入頁面仍不記住原頁', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    failSignOutMarker('signOut')
    const router = await mountGuarded('/files')
    await act(async () => latest!.signOut())
    expect(router.state.location.pathname).toBe('/login')

    await act(async () => router.navigate('/files?folder=3'))
    expect(router.state.location.pathname).toBe('/login')
    expect(router.state.location.state).toBeNull()
  })

  it('登入時寫不進新標記（改為刪掉舊的登出標記），重新整理後仍是新的登入者', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    failSignOutMarker('signIn')
    const auth = await mountAuth()
    await act(async () => auth().signOut())
    await act(async () => auth().signIn(1))
    expect(auth().userId).toBe(1)

    reload()
    const reloaded = await mountAuth()
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(reloaded().userId).toBe(1)
  })

  it('登入時寫不進新標記，會刪掉舊的登出標記；到外站後（window.name 被清掉）再開啟本站仍是新的登入者', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    failSignOutMarker('signIn')
    const auth = await mountAuth()
    await act(async () => auth().signOut())
    expect(sessionStorage.getItem('eip.auth.signedOut.v1')).toMatch(/^1:/)
    await act(async () => auth().signIn(1))
    expect(sessionStorage.getItem('eip.auth.signedOut.v1')).toBeNull()

    reload()
    clearSignOutWindowName()
    const reloaded = await mountAuth()
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(reloaded().userId).toBe(1)
  })
})

describe('Pages restored from the back-forward cache', () => {
  it('按上一頁從往返快取還原登出前的頁面時，依存檔改為未登入並導到 /login，不記住原頁', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    const router = await mountGuarded('/files')
    // 還原前已在這個分頁登出（頁面狀態仍是登出前）
    localStorage.removeItem(AUTH_STORAGE_KEY)
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(latest!.userId).toBeNull()
    expect(router.state.location.pathname).toBe('/login')
    expect(router.state.location.state).toBeNull()
  })

  it('同分頁登入後整頁導覽、在新頁面登出（登入紀錄清不掉），按上一頁還原舊頁時仍是未登入並提示', async () => {
    const real = window.localStorage
    const router = await mountGuarded('/login')
    await act(async () => latest!.signIn(9))
    await act(async () => router.navigate('/files'))
    expect(latest!.userId).toBe(9)

    // 新頁面登出：登出標記寫進 sessionStorage，但 eip.auth.v1 刪不掉也改寫不了（仍是 9）
    writeMarkerFromAnotherPage(true)
    expect(real.getItem(AUTH_STORAGE_KEY)).toBe('9')

    // 按上一頁：瀏覽器從往返快取還原舊頁面（記憶體裡是登入後的狀態）
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(latest!.userId).toBeNull()
    expect(latest!.otherTabsMayStillBeSignedIn).toBe(true)
    expect(router.state.location.pathname).toBe('/login')
    expect(router.state.location.state).toBeNull()
  })

  it('舊頁面自己寫不進登出標記時，同分頁其他頁面較早的「未登出」不會蓋過它', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    writeMarkerFromAnotherPage(false)
    failSignOutMarker('signOut')
    const auth = await mountAuth()
    await act(async () => auth().signOut())
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(auth().userId).toBeNull()
  })

  it('一般載入頁面（登入狀態沒變）不會被當成登出', async () => {
    const router = await mountGuarded('/files')
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(router.state.location.state).toEqual({ from: '/files' })
    expect(sessionStorage.getItem('eip.auth.signedOut.v1')).toBeNull()
  })
})

describe('Sign-out marker survives a reload when sessionStorage rejects every write (#48)', () => {
  /** sessionStorage 讀得到登出標記，但寫入與刪除都被拒絕 */
  function failEveryMarkerWrite() {
    const real = window.sessionStorage
    const storage = {
      getItem: (key: string) => real.getItem(key),
      setItem: (key: string, value: string) => {
        if (key === 'eip.auth.signedOut.v1') throw new Error('blocked')
        real.setItem(key, value)
      },
      removeItem: (key: string) => {
        if (key === 'eip.auth.signedOut.v1') throw new Error('blocked')
        real.removeItem(key)
      },
      clear: () => real.clear(),
      key: (index: number) => real.key(index),
      get length() {
        return real.length
      },
    }
    vi.spyOn(window, 'sessionStorage', 'get').mockReturnValue(storage)
  }

  /** localStorage 讀得到登入紀錄，但刪除與改寫都被拒絕 */
  function failClearingSignIn() {
    const real = window.localStorage
    const failing = {
      getItem: (key: string) => real.getItem(key),
      setItem: (key: string, value: string) => {
        if (key === AUTH_STORAGE_KEY) throw new Error('blocked')
        real.setItem(key, value)
      },
      removeItem: (key: string) => {
        if (key === AUTH_STORAGE_KEY) throw new Error('blocked')
        real.removeItem(key)
      },
      clear: () => real.clear(),
      key: (index: number) => real.key(index),
      get length() {
        return real.length
      },
    }
    vi.spyOn(window, 'localStorage', 'get').mockReturnValue(failing)
  }

  it('情境 1：登出時寫不進標記、登入紀錄也清不掉，重新整理後仍是未登入（不恢復上一位）', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    // 登入時留下的「未登出」標記
    writeMarkerFromAnotherPage(false)
    failEveryMarkerWrite()
    failClearingSignIn()
    const auth = await mountAuth()
    expect(auth().userId).toBe(9)
    await act(async () => auth().signOut())
    expect(auth().userId).toBeNull()

    reload()
    const reloaded = await mountAuth()
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(reloaded().userId).toBeNull()
    expect(reloaded().otherTabsMayStillBeSignedIn).toBe(true)
  })

  it('情境 1：重新整理後進需登入的頁面，仍被導到 /login', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    writeMarkerFromAnotherPage(false)
    failEveryMarkerWrite()
    failClearingSignIn()
    const auth = await mountAuth()
    await act(async () => auth().signOut())

    reload()
    const router = await mountGuarded('/files')
    expect(latest!.userId).toBeNull()
    expect(router.state.location.pathname).toBe('/login')
  })

  it('情境 2：登入時刪不掉、也改寫不了舊的「已登出」標記，重新整理後仍是新的登入者', async () => {
    // 之前在這個分頁登出過
    writeMarkerFromAnotherPage(true)
    failEveryMarkerWrite()
    const auth = await mountAuth()
    expect(auth().userId).toBeNull()
    await act(async () => auth().signIn(1))
    expect(auth().userId).toBe(1)

    reload()
    const reloaded = await mountAuth()
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(reloaded().userId).toBe(1)
  })

  it('登入時新的登入者存不進去、舊的登出標記也改不了，重新整理後回到未登入（不恢復上一位）', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    writeMarkerFromAnotherPage(true)
    failEveryMarkerWrite()
    failClearingSignIn()
    const auth = await mountAuth()
    expect(auth().userId).toBeNull()
    await act(async () => auth().signIn(1))
    expect(auth().userId).toBe(1)

    reload()
    const reloaded = await mountAuth()
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(reloaded().userId).toBeNull()
  })

  it('登入時存檔寫不進去，但存檔本來就是同一位，重新整理後仍是這位登入者', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    writeMarkerFromAnotherPage(true)
    failEveryMarkerWrite()
    failClearingSignIn()
    const auth = await mountAuth()
    await act(async () => auth().signIn(9))

    reload()
    const reloaded = await mountAuth()
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(reloaded().userId).toBe(9)
  })

  it('新的登入者存不進去時，按上一頁從往返快取還原頁面仍是新的登入者，之後重新整理也不恢復上一位', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    writeMarkerFromAnotherPage(true)
    failEveryMarkerWrite()
    failClearingSignIn()
    const auth = await mountAuth()
    await act(async () => auth().signIn(1))

    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(auth().userId).toBe(1)

    reload()
    const reloaded = await mountAuth()
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(reloaded().userId).toBeNull()
  })

  it('只在目前頁面登入後，同分頁其他頁面登出了：還原這個頁面時是未登入', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    writeMarkerFromAnotherPage(true)
    failEveryMarkerWrite()
    failClearingSignIn()
    const auth = await mountAuth()
    await act(async () => auth().signIn(1))

    writeMarkerFromAnotherPage(true)
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(auth().userId).toBeNull()
  })

  it('新的登入者已存檔、緊接著的讀取失敗一次，重新整理後仍是新的登入者', async () => {
    writeMarkerFromAnotherPage(true)
    const real = window.localStorage
    let failNextRead = false
    const flaky = {
      getItem: (key: string) => {
        if (key === AUTH_STORAGE_KEY && failNextRead) {
          failNextRead = false
          throw new Error('read failed')
        }
        return real.getItem(key)
      },
      setItem: (key: string, value: string) => {
        real.setItem(key, value)
        if (key === AUTH_STORAGE_KEY) failNextRead = true
      },
      removeItem: (key: string) => real.removeItem(key),
      clear: () => real.clear(),
      key: (index: number) => real.key(index),
      get length() {
        return real.length
      },
    }
    vi.spyOn(window, 'localStorage', 'get').mockReturnValue(flaky)
    const auth = await mountAuth()
    await act(async () => auth().signIn(1))
    expect(real.getItem(AUTH_STORAGE_KEY)).toBe('1')

    // 讀取失敗只發生在寫入後緊接著那一次（登入流程沒讀的話也不延到重新整理）
    failNextRead = false
    reload()
    const reloaded = await mountAuth()
    expect(reloaded().userId).toBe(1)
  })

  it('只在目前頁面登入後，同分頁其他頁面在同一時間（或時鐘較早）登出：還原這個頁面時是未登入', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      // 時鐘停住：其他頁面登出取得的序號只比存下來的大 1
      vi.setSystemTime(new Date(2026, 11, 16, 10, 0))
      localStorage.setItem(AUTH_STORAGE_KEY, '9')
      writeMarkerFromAnotherPage(true)
      failEveryMarkerWrite()
      failClearingSignIn()
      const auth = await mountAuth()
      await act(async () => auth().signIn(1))

      writeMarkerFromAnotherPage(true)
      await act(async () => {
        window.dispatchEvent(new Event('pageshow'))
      })
      expect(auth().userId).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('只在目前頁面登入後，其他分頁把同一位存進存檔了：重新整理後仍是這位登入者', async () => {
    const real = window.localStorage
    real.setItem(AUTH_STORAGE_KEY, '9')
    writeMarkerFromAnotherPage(true)
    failEveryMarkerWrite()
    failClearingSignIn()
    const auth = await mountAuth()
    await act(async () => auth().signIn(1))

    // 其他分頁成功存下同一位
    real.setItem(AUTH_STORAGE_KEY, '1')
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: AUTH_STORAGE_KEY, storageArea: window.localStorage }))
    })
    expect(auth().userId).toBe(1)

    reload()
    const reloaded = await mountAuth()
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(reloaded().userId).toBe(1)
  })

  it.each([
    ['sessionStorage 正常', false],
    ['sessionStorage 拒絕寫入登出標記', true],
  ])('還原頁面（pageshow）時登入紀錄讀取失敗一次：維持登入，恢復後重新整理仍是同一位（%s）', async (_label, rejectMarker) => {
    const real = window.localStorage
    let failNextRead = false
    const flaky = {
      getItem: (key: string) => {
        if (key === AUTH_STORAGE_KEY && failNextRead) {
          failNextRead = false
          throw new Error('read failed')
        }
        return real.getItem(key)
      },
      setItem: (key: string, value: string) => real.setItem(key, value),
      removeItem: (key: string) => real.removeItem(key),
      clear: () => real.clear(),
      key: (index: number) => real.key(index),
      get length() {
        return real.length
      },
    }
    vi.spyOn(window, 'localStorage', 'get').mockReturnValue(flaky)
    if (rejectMarker) failEveryMarkerWrite()
    const auth = await mountAuth()
    await act(async () => auth().signIn(1))

    failNextRead = true
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(auth().userId).toBe(1)

    reload()
    const reloaded = await mountAuth()
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(reloaded().userId).toBe(1)
  })

  it('window.name 原有的內容一字不差保留（包含開頭的換行）', async () => {
    window.name = '\n\nother-app-state\n'
    failEveryMarkerWrite()
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    const auth = await mountAuth()
    await act(async () => auth().signOut())
    expect(window.name).toMatch(/^eip\.auth\.signedOut\.v1=1:\d+\n\n\nother-app-state\n$/)
    await act(async () => auth().signIn(9))
    expect(window.name).toMatch(/^eip\.auth\.signedOut\.v1=0:\d+\n\n\nother-app-state\n$/)
    clearSignOutWindowName()
    expect(window.name).toBe('\n\nother-app-state\n')
    window.name = ''
  })

  it('sessionStorage 恢復可寫後再登入，會清掉 window.name 裡舊的登出標記；之後 sessionStorage 被清掉也不會又被判成登出', async () => {
    window.name = 'other-app-state'
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    failEveryMarkerWrite()
    const auth = await mountAuth()
    await act(async () => auth().signOut())
    expect(window.name).toMatch(/^eip\.auth\.signedOut\.v1=1:/)

    vi.restoreAllMocks()
    await act(async () => auth().signIn(1))
    expect(sessionStorage.getItem('eip.auth.signedOut.v1')).toMatch(/^0:/)
    expect(window.name).toBe('other-app-state')

    sessionStorage.clear()
    reload()
    const reloaded = await mountAuth()
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(reloaded().userId).toBe(1)
    window.name = ''
  })
  /** sessionStorage 的登出標記讀取拋錯（寫入照常） */
  function failReadingMarker() {
    const real = window.sessionStorage
    const storage = {
      getItem: (key: string) => {
        if (key === 'eip.auth.signedOut.v1') throw new Error('blocked')
        return real.getItem(key)
      },
      setItem: (key: string, value: string) => real.setItem(key, value),
      removeItem: (key: string) => real.removeItem(key),
      clear: () => real.clear(),
      key: (index: number) => real.key(index),
      get length() {
        return real.length
      },
    }
    vi.spyOn(window, 'sessionStorage', 'get').mockReturnValue(storage)
  }

  it('只在目前頁面登入後，重新整理時讀不到登出標記：維持未登入，不恢復上一位', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    writeMarkerFromAnotherPage(true)
    failClearingSignIn()
    const auth = await mountAuth()
    await act(async () => auth().signIn(1))
    expect(auth().userId).toBe(1)
    expect(sessionStorage.getItem('eip.auth.signedOut.v1')).toMatch(/^1:/)

    reload()
    failReadingMarker()
    const reloaded = await mountAuth()
    await act(async () => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(reloaded().userId).toBeNull()
    expect(reloaded().otherTabsMayStillBeSignedIn).toBe(false)

    // 讀得到之後重新整理：標記仍是「已登出」（讀不到期間沒有寫下任何標記）
    vi.restoreAllMocks()
    failClearingSignIn()
    reload()
    expect((await mountAuth())().userId).toBeNull()
  })

  it('sessionStorage 被清除的 storage 事件（例如同源 iframe）不會讓只在目前頁面登入的人切回上一位', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    writeMarkerFromAnotherPage(true)
    failEveryMarkerWrite()
    failClearingSignIn()
    const auth = await mountAuth()
    await act(async () => auth().signIn(1))
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: null, storageArea: window.sessionStorage }))
    })
    expect(auth().userId).toBe(1)

    reload()
    expect((await mountAuth())().userId).toBeNull()
  })

  it('其他分頁換人登入時這個分頁剛好讀不到存檔：維持目前的登入者，不寫下登出標記', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '1')
    const auth = await mountAuth()
    expect(auth().userId).toBe(1)
    localStorage.setItem(AUTH_STORAGE_KEY, '2')

    const real = window.localStorage
    let failNextRead = true
    vi.spyOn(window, 'localStorage', 'get').mockReturnValue({
      getItem: (key: string) => {
        if (key === AUTH_STORAGE_KEY && failNextRead) {
          failNextRead = false
          throw new Error('read failed')
        }
        return real.getItem(key)
      },
      setItem: (key: string, value: string) => real.setItem(key, value),
      removeItem: (key: string) => real.removeItem(key),
      clear: () => real.clear(),
      key: (index: number) => real.key(index),
      get length() {
        return real.length
      },
    })
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: AUTH_STORAGE_KEY, newValue: '2', storageArea: window.localStorage }))
    })
    expect(auth().userId).toBe(1)

    vi.restoreAllMocks()
    reload()
    expect((await mountAuth())().userId).toBe(2)
  })

  /** sessionStorage 的登出標記：第 failOn 次讀取起拋錯 count 次（寫入照常） */
  function failMarkerReads(failOn: number, count = 1) {
    const real = window.sessionStorage
    let reads = 0
    vi.spyOn(window, 'sessionStorage', 'get').mockReturnValue({
      getItem: (key: string) => {
        if (key === 'eip.auth.signedOut.v1') {
          reads++
          if (reads >= failOn && reads < failOn + count) throw new Error('read failed')
        }
        return real.getItem(key)
      },
      setItem: (key: string, value: string) => real.setItem(key, value),
      removeItem: (key: string) => real.removeItem(key),
      clear: () => real.clear(),
      key: (index: number) => real.key(index),
      get length() {
        return real.length
      },
    })
  }

  it('重新整理時只有第二次讀取登出標記失敗：仍是未登入，不恢復上一位（只讀一次標記）', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    writeMarkerFromAnotherPage(true)
    failMarkerReads(2)
    expect((await mountAuth())().userId).toBeNull()
  })

  it('登出時讀不到也寫不進 sessionStorage、時鐘又倒退：window.name 的新登出標記仍蓋過 sessionStorage 裡序號較大的舊標記', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    // 時鐘倒退前寫下的「未登出」，序號比現在大
    sessionStorage.setItem('eip.auth.signedOut.v1', `0:${Date.now() + 1_000_000_000}`)
    const auth = await mountAuth()
    expect(auth().userId).toBe(9)

    const real = window.sessionStorage
    vi.spyOn(window, 'sessionStorage', 'get').mockReturnValue({
      getItem: () => {
        throw new Error('read failed')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => {
        throw new Error('blocked')
      },
      clear: () => real.clear(),
      key: (index: number) => real.key(index),
      get length() {
        return real.length
      },
    })
    failClearingSignIn()
    await act(async () => auth().signOut())
    expect(auth().userId).toBeNull()

    // sessionStorage 恢復可讀後重新整理：仍是未登入
    vi.restoreAllMocks()
    failClearingSignIn()
    reload()
    expect((await mountAuth())().userId).toBeNull()
  })

  it('其他分頁登出時這個分頁剛好讀不到存檔：維持原狀，補讀時跟著登出', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      localStorage.setItem(AUTH_STORAGE_KEY, '1')
      const auth = await mountAuth()
      localStorage.removeItem(AUTH_STORAGE_KEY)
      const real = window.localStorage
      let failNextRead = true
      vi.spyOn(window, 'localStorage', 'get').mockReturnValue({
        getItem: (key: string) => {
          if (key === AUTH_STORAGE_KEY && failNextRead) {
            failNextRead = false
            throw new Error('read failed')
          }
          return real.getItem(key)
        },
        setItem: (key: string, value: string) => real.setItem(key, value),
        removeItem: (key: string) => real.removeItem(key),
        clear: () => real.clear(),
        key: (index: number) => real.key(index),
        get length() {
          return real.length
        },
      })
      await act(async () => {
        window.dispatchEvent(new StorageEvent('storage', { key: AUTH_STORAGE_KEY, storageArea: window.localStorage }))
      })
      expect(auth().userId).toBe(1)

      await act(async () => {
        vi.advanceTimersByTime(AUTH_READ_RETRY_MS)
      })
      expect(auth().userId).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('同分頁新頁面登出後，還原舊頁時剛好讀不到新標記：維持原狀，補讀時改為未登入', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      localStorage.setItem(AUTH_STORAGE_KEY, '1')
      const auth = await mountAuth()
      await act(async () => auth().signIn(1))
      // 同分頁的新頁面登出
      writeMarkerFromAnotherPage(true)
      localStorage.removeItem(AUTH_STORAGE_KEY)

      failMarkerReads(1)
      await act(async () => {
        window.dispatchEvent(new Event('pageshow'))
      })
      expect(auth().userId).toBe(1)

      await act(async () => {
        vi.advanceTimersByTime(AUTH_READ_RETRY_MS)
      })
      expect(auth().userId).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('判斷事件來源時取 sessionStorage 會拋錯：同源 iframe 清除 sessionStorage 的事件仍不會讓只在目前頁面登入的人切回上一位', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, '9')
    writeMarkerFromAnotherPage(true)
    const iframeSession = window.sessionStorage
    failEveryMarkerWrite()
    failClearingSignIn()
    const auth = await mountAuth()
    await act(async () => auth().signIn(1))

    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new Error('blocked')
    })
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: null, storageArea: iframeSession }))
    })
    expect(auth().userId).toBe(1)
  })
  it('補讀排定後才按登出（舊存檔清不掉）：補讀不撤銷這次登出，重新整理後仍未登入', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      localStorage.setItem(AUTH_STORAGE_KEY, '1')
      const auth = await mountAuth()
      // 其他分頁換成 2 號
      localStorage.setItem(AUTH_STORAGE_KEY, '2')
      const real = window.localStorage
      let failNextRead = true
      vi.spyOn(window, 'localStorage', 'get').mockReturnValue({
        getItem: (key: string) => {
          if (key === AUTH_STORAGE_KEY && failNextRead) {
            failNextRead = false
            throw new Error('read failed')
          }
          return real.getItem(key)
        },
        setItem: (key: string, value: string) => {
          if (key === AUTH_STORAGE_KEY) throw new Error('blocked')
          real.setItem(key, value)
        },
        removeItem: (key: string) => {
          if (key === AUTH_STORAGE_KEY) throw new Error('blocked')
          real.removeItem(key)
        },
        clear: () => real.clear(),
        key: (index: number) => real.key(index),
        get length() {
          return real.length
        },
      })
      // 收到事件時讀不到存檔：維持 1 號並排定補讀
      await act(async () => {
        window.dispatchEvent(new StorageEvent('storage', { key: AUTH_STORAGE_KEY, storageArea: window.localStorage }))
      })
      expect(auth().userId).toBe(1)

      // 補讀前按登出，存檔（2 號）清不掉
      await act(async () => auth().signOut())
      expect(auth().userId).toBeNull()
      await act(async () => {
        vi.advanceTimersByTime(AUTH_READ_RETRY_MS)
      })
      expect(auth().userId).toBeNull()

      reload()
      expect((await mountAuth())().userId).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})
