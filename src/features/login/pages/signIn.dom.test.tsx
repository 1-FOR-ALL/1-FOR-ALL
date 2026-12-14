// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLoginService } from '../data/loginService'
import {
  banners,
  byText,
  click,
  field,
  fieldError,
  memoryStorage,
  mountLogin,
  pageText,
  path,
  submit,
  authUserId,
  type,
  unmountLogin,
} from '../test/mountLogin'

// 固定系統時間，測試結果不隨當天日期改變（個別測試可再改時間）
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 16, 10, 0))
})

afterEach(() => {
  unmountLogin()
  vi.useRealTimers()
})

async function signIn(username: string, password: string) {
  await type(field('帳號'), username)
  await type(field('密碼'), password)
  await click(byText('登入'))
}

describe('Sign-in page', () => {
  it('shows the brand, fields and buttons', async () => {
    await mountLogin('/login')
    expect(pageText()).toContain('1 FOR ALL')
    expect(pageText()).toContain('企業資訊入口')
    expect(field('密碼').type).toBe('password')
    expect(byText('忘記密碼？')).toBeTruthy()
  })

  // spectra-scenario: login-signin / Successful sign-in
  it('Successful sign-in', async () => {
    const app = await mountLogin('/login')
    await signIn(' USER009 ', 'Passw0rd!')
    expect(path(app)).toBe('/')
    expect(authUserId()).toBe(9)
  })

  it('Enter submits the form', async () => {
    const app = await mountLogin('/login')
    await type(field('帳號'), 'user009')
    await type(field('密碼'), 'Passw0rd!')
    await submit(field('密碼'))
    expect(path(app)).toBe('/')

    const again = await mountLogin('/login')
    await type(field('帳號'), 'user009')
    await type(field('密碼'), 'Passw0rd!')
    await submit(field('帳號'))
    expect(path(again)).toBe('/')
  })

  // spectra-scenario: login-signin / Empty fields
  it('Empty fields', async () => {
    const app = await mountLogin('/login')
    await click(byText('登入'))
    expect(fieldError('帳號')).toBe('請輸入帳號')
    expect(fieldError('密碼')).toBe('請輸入密碼')
    expect(path(app)).toBe('/login')
    await signIn('user009', 'x')
    expect(banners()[0]).toContain('剩餘嘗試次數 4 次')
  })

  it('forgot password link', async () => {
    const app = await mountLogin('/login')
    await click(byText('忘記密碼？'))
    expect(path(app)).toBe('/forgot-password')
  })

  it('storage failure shows a banner', async () => {
    const storage = memoryStorage(true)
    const app = await mountLogin('/login', { service: createLoginService({ storage }) })
    await signIn('user009', 'wrong')
    expect(banners()).toEqual(['無法儲存，瀏覽器儲存空間不足'])
    expect(path(app)).toBe('/login')
  })

  // spectra-scenario: login-signin / Full storage does not block a correct password
  // spectra-scenario: login-signin / Storage banner clears on the next submit
  it('a storage banner clears when the next submit is stopped by field validation', async () => {
    const storage = memoryStorage(true)
    await mountLogin('/login', { service: createLoginService({ storage }) })
    await signIn('user009', 'wrong')
    expect(banners()).toEqual(['無法儲存，瀏覽器儲存空間不足'])
    storage.failWrites = false
    await type(field('密碼'), '')
    await click(byText('登入'))
    expect(fieldError('密碼')).toBe('請輸入密碼')
    expect(banners()).toEqual([])
  })

  it('full storage does not block a correct password', async () => {
    const storage = memoryStorage(true)
    const app = await mountLogin('/login', { service: createLoginService({ storage }) })
    await signIn('user009', 'Passw0rd!')
    expect(banners()).toEqual([])
    expect(path(app)).not.toBe('/login')
  })
})

describe('Failed attempts and lockout', () => {
  it('Remaining attempts', async () => {
    await mountLogin('/login')
    await signIn('user009', 'wrong')
    expect(banners()).toEqual(['帳號或密碼錯誤剩餘嘗試次數 4 次，連續錯誤 5 次將暫時鎖定 1 分鐘。'])
    expect(fieldError('密碼')).toBe('帳號或密碼錯誤，請重新輸入')
    expect(field('密碼').value).toBe('')
  })

  it('Lockout and recovery', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date(2026, 11, 8, 10, 0, 0))
    const app = await mountLogin('/login')
    for (let i = 0; i < 4; i++) {
      await type(field('密碼'), 'wrong')
      await type(field('帳號'), 'user009')
      await click(byText('登入'))
    }
    expect(banners()[0]).toContain('剩餘嘗試次數 1 次')
    await type(field('密碼'), 'wrong')
    await click(byText('登入'))
    expect(banners()).toEqual(['帳號已暫時鎖定連續輸入錯誤 5 次，請於 1 分鐘後再試。'])
    expect(field('帳號').disabled).toBe(true)
    expect(field('密碼').disabled).toBe(true)
    expect((byText('登入') as HTMLButtonElement).disabled).toBe(true)
    expect(() => byText('忘記密碼？')).toThrow()

    await act(async () => vi.advanceTimersByTime(59_000))
    expect(field('密碼').disabled).toBe(true)
    await act(async () => vi.advanceTimersByTime(1_000))
    expect(field('密碼').disabled).toBe(false)
    expect(banners()).toEqual([])

    await type(field('密碼'), 'Passw0rd!')
    await click(byText('登入'))
    expect(path(app)).toBe('/')
  })

  it('locked page offers email reset', async () => {
    const app = await mountLogin('/login')
    for (let i = 0; i < 5; i++) await signIn('user009', 'wrong')
    await click(byText('改用 Email 重設密碼'))
    expect(path(app)).toBe('/forgot-password')
  })
})
