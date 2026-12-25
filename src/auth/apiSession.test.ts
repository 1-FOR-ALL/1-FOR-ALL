// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '../types'
import {
  API_SESSION_KEY,
  clearApiSession,
  dropUnpersistedApiSession,
  forgetApiSessionInPage,
  isApiSessionPersisted,
  isCurrentApiToken,
  readApiSession,
  readApiSessionState,
  requestApiSessionCheck,
  subscribeApiSession,
  writeApiSession,
  type ApiSession,
} from './apiSession'

const user: User = { id: 21, name: '測試員', role: 'manager', department: 'hr' }
const session = (overrides: Partial<ApiSession> = {}): ApiSession => ({ token: 'tok', expiresAt: 2_000, user, ...overrides })

/** 真正的 localStorage：breakStorage 換掉 window.localStorage 的期間，測試仍用它看存檔 */
const realStorage = window.localStorage

/** 讓 localStorage 的某個操作拋錯，其他照常（afterEach 的 restoreAllMocks 會還原） */
function breakStorage(method: 'getItem' | 'setItem') {
  const broken = new Proxy(realStorage, {
    get(target, property) {
      if (property === method) {
        return () => {
          throw new DOMException('blocked', 'SecurityError')
        }
      }
      const value = Reflect.get(target, property)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  vi.spyOn(window, 'localStorage', 'get').mockReturnValue(broken)
}

beforeEach(() => {
  localStorage.clear()
  forgetApiSessionInPage()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('apiSession', () => {
  it('存下後讀得回來，內容沒變時回傳同一個物件', () => {
    writeApiSession(session())
    const first = readApiSession(1_000)
    expect(first).toEqual(session())
    expect(readApiSession(1_000)).toBe(first)
  })

  it('到期後視為沒有憑證', () => {
    writeApiSession(session())
    expect(readApiSession(1_999)).not.toBeNull()
    expect(readApiSession(2_000)).toBeNull()
  })

  it('清除後讀不到', () => {
    writeApiSession(session())
    clearApiSession()
    expect(readApiSession(1_000)).toBeNull()
    expect(localStorage.getItem(API_SESSION_KEY)).toBeNull()
  })

  it.each([
    ['不是 JSON', 'not json'],
    ['沒有 token', JSON.stringify({ expiresAt: 2_000, user })],
    ['角色不認得', JSON.stringify({ token: 'tok', expiresAt: 2_000, user: { ...user, role: 'boss' } })],
    ['部門不認得', JSON.stringify({ token: 'tok', expiresAt: 2_000, user: { ...user, department: 'legal' } })],
    ['id 不是數字', JSON.stringify({ token: 'tok', expiresAt: 2_000, user: { ...user, id: '21' } })],
  ])('存檔內容%s時視為沒有憑證', (_name, raw) => {
    localStorage.setItem(API_SESSION_KEY, raw)
    expect(readApiSession(1_000)).toBeNull()
  })

  it('寫不進 localStorage 時只在目前頁面有效', () => {
    const blocked = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    writeApiSession(session())
    expect(readApiSession(1_000)).toEqual(session())
    // 重新整理後記憶體裡的憑證就沒有了，存檔裡也沒有
    forgetApiSessionInPage()
    expect(readApiSession(1_000)).toBeNull()
    blocked.mockRestore()
    expect(readApiSession(1_000)).toBeNull()
  })

  it('寫入、清除與其他分頁的變更都會通知訂閱者', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeApiSession(listener)
    writeApiSession(session())
    expect(listener).toHaveBeenCalledTimes(1)
    clearApiSession()
    expect(listener).toHaveBeenCalledTimes(2)
    window.dispatchEvent(new StorageEvent('storage', { key: API_SESSION_KEY }))
    expect(listener).toHaveBeenCalledTimes(3)
    window.dispatchEvent(new StorageEvent('storage', { key: 'other' }))
    expect(listener).toHaveBeenCalledTimes(3)
    unsubscribe()
    writeApiSession(session())
    expect(listener).toHaveBeenCalledTimes(3)
  })
})

describe('readApiSessionState', () => {
  const failRead = () => breakStorage('getItem')

  it('分清楚沒有、有效、到期', () => {
    expect(readApiSessionState(1_000)).toEqual({ status: 'none' })
    writeApiSession(session())
    expect(readApiSessionState(1_000)).toEqual({ status: 'ok', session: session(), verified: true })
    expect(readApiSessionState(2_000)).toEqual({ status: 'expired' })
    localStorage.setItem(API_SESSION_KEY, '{壞掉')
    expect(readApiSessionState(1_000)).toEqual({ status: 'none' })
  })

  it('讀取拋錯、這個頁面也沒讀到過：unreadable，不是 none', () => {
    localStorage.setItem(API_SESSION_KEY, JSON.stringify(session()))
    failRead()
    expect(readApiSessionState(1_000)).toEqual({ status: 'unreadable' })
    expect(readApiSession(1_000)).toBeNull()
  })

  it('讀取拋錯、先前讀到過：沿用先前讀到的憑證，但標成沒有經過確認', () => {
    writeApiSession(session())
    const before = readApiSession(1_000)
    failRead()
    expect(readApiSession(1_000)).toBe(before)
    expect(readApiSessionState(1_000)).toEqual({ status: 'ok', session: session(), verified: false })
  })

  it('讀取拋錯、先前讀到的那一份已到期：unreadable，不是 expired（存檔裡可能已是其他分頁的新憑證）', () => {
    writeApiSession(session())
    readApiSession(1_000)
    // 其他分頁換了新憑證，這個頁面讀不到
    realStorage.setItem(API_SESSION_KEY, JSON.stringify(session({ token: 'new', expiresAt: 9_000 })))
    failRead()
    expect(readApiSessionState(2_000)).toEqual({ status: 'unreadable' })
    vi.restoreAllMocks()
    expect(readApiSession(2_000)?.token).toBe('new')
  })

  it('isCurrentApiToken：確實讀到同一個 token 才算', () => {
    writeApiSession(session())
    vi.spyOn(Date, 'now').mockReturnValue(1_000)
    expect(isCurrentApiToken('tok')).toBe(true)
    expect(isCurrentApiToken('other')).toBe(false)
    failRead()
    expect(isCurrentApiToken('tok')).toBe(false)
  })

  it('清除後讀取拋錯：不會把清掉的憑證讀回來', () => {
    writeApiSession(session())
    readApiSession(1_000)
    clearApiSession()
    failRead()
    expect(readApiSessionState(1_000)).toEqual({ status: 'unreadable' })
  })

  it('其他分頁清掉憑證後讀取拋錯：不會把清掉的憑證讀回來', () => {
    writeApiSession(session())
    localStorage.removeItem(API_SESSION_KEY)
    expect(readApiSession(1_000)).toBeNull()
    failRead()
    expect(readApiSession(1_000)).toBeNull()
  })
})

describe('writeApiSession 有沒有存進去', () => {
  it('存進去回傳 true', () => {
    expect(writeApiSession(session())).toBe(true)
    expect(isApiSessionPersisted()).toBe(true)
  })

  it('寫不進去回傳 false，只在目前頁面有效，存檔裡的舊憑證不動', () => {
    writeApiSession(session({ token: 'old' }))
    breakStorage('setItem')
    expect(writeApiSession(session({ token: 'new' }))).toBe(false)
    expect(isApiSessionPersisted()).toBe(false)
    expect(readApiSession(1_000)?.token).toBe('new')
    expect(JSON.parse(realStorage.getItem(API_SESSION_KEY)!).token).toBe('old')
    vi.restoreAllMocks()
    clearApiSession()
    expect(isApiSessionPersisted()).toBe(true)
  })

  it('dropUnpersistedApiSession 只丟掉目前頁面的那一份，存檔不動', () => {
    writeApiSession(session({ token: 'old' }))
    dropUnpersistedApiSession()
    expect(readApiSession(1_000)?.token).toBe('old')
    breakStorage('setItem')
    writeApiSession(session({ token: 'new' }))
    vi.restoreAllMocks()
    const listener = vi.fn()
    const unsubscribe = subscribeApiSession(listener)
    dropUnpersistedApiSession()
    unsubscribe()
    expect(listener).toHaveBeenCalledTimes(1)
    expect(isApiSessionPersisted()).toBe(true)
    expect(readApiSession(1_000)?.token).toBe('old')
  })
})

describe('requestApiSessionCheck', () => {
  it('通知訂閱者重新檢查', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeApiSession(listener)
    requestApiSessionCheck()
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
  })
})
