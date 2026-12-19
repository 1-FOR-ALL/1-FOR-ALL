// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '../types'
import {
  API_SESSION_KEY,
  clearApiSession,
  forgetApiSessionInPage,
  readApiSession,
  subscribeApiSession,
  writeApiSession,
  type ApiSession,
} from './apiSession'

const user: User = { id: 21, name: '測試員', role: 'manager', department: 'hr' }
const session = (overrides: Partial<ApiSession> = {}): ApiSession => ({ token: 'tok', expiresAt: 2_000, user, ...overrides })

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
