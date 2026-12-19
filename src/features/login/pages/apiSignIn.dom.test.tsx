// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { API_SESSION_KEY, forgetApiSessionInPage, readApiSession, writeApiSession } from '../../../auth/apiSession'
import type { EmployeeDto } from '../../../auth/authApi'
import { AUTH_STORAGE_KEY } from '../../../auth/AuthProvider'
import { forgetSignOutInPage } from '../../../auth/signOutMarker'
import { clearPendingSignIn } from '../data/pendingSignIn'
import { authUserId, banners, byText, click, field, fieldError, mountLogin, pageText, path, type, unmountLogin } from '../test/mountLogin'

/*
 * 改用後端 API（設定了 VITE_API_BASE_URL）時的登入頁與首次登入改密碼頁。
 * fetch 換成假的後端：依「方法 路徑」回應，並記下每次請求。
 */

const employee: EmployeeDto = {
  id: '21',
  employee_no: 'E021',
  name: '測試員',
  job_title: null,
  department_id: '1',
  department: 'hr',
  job_grade_id: '2',
  job_grade: 'manager',
  email: 'tester@company.com',
  account_status: 'active',
  created_at: '2026-12-01T00:00:00.000Z',
}

const loginData = (mustChange = false) => ({
  access_token: 'tok-1',
  token_type: 'Bearer',
  expires_in: 3600,
  employee_id: '21',
  must_change_password: mustChange,
})

type Reply = { status: number; body?: unknown } | 'network'
interface Call {
  route: string
  body: unknown
  authorization: string | undefined
}

let routes: Record<string, Reply>
let calls: Call[]

const ok = (data: unknown): Reply => ({ status: 200, body: { message: 'ok', data } })
const fail = (status: number, message: string, code?: string): Reply => ({ status, body: { message, ...(code ? { code } : {}) } })
const callsTo = (route: string) => calls.filter((call) => call.route === route)

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  forgetApiSessionInPage()
  forgetSignOutInPage()
  clearPendingSignIn()
  routes = { 'GET /api/auth/me': ok(employee) }
  calls = []
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const route = `${init.method ?? 'GET'} ${url.replace('https://api.test', '')}`
    const headers = init.headers as Record<string, string> | undefined
    calls.push({ route, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined, authorization: headers?.Authorization })
    const reply = routes[route]
    if (!reply) throw new Error(`測試沒有設定 ${route} 的回應`)
    if (reply === 'network') throw new TypeError('Failed to fetch')
    return new Response(reply.status === 204 ? null : JSON.stringify(reply.body), { status: reply.status })
  })
})

afterEach(() => {
  unmountLogin()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

/** 等假的後端回應與後續的畫面更新跑完 */
async function settle() {
  for (let i = 0; i < 3; i++) await act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))
}

async function signIn(email: string, password: string) {
  await type(field('Email'), email)
  await type(field('密碼'), password)
  await click(byText('登入'))
  await settle()
}

describe('Sign-in page (backend API)', () => {
  it('以 Email 與密碼登入，登入者來自後端', async () => {
    routes['POST /api/auth/login'] = ok(loginData())
    const app = await mountLogin('/login')
    expect(pageText()).toContain('1 FOR ALL')
    await signIn(' Tester@Company.com ', 'Passw0rd!')

    expect(callsTo('POST /api/auth/login')[0].body).toEqual({ email: 'Tester@Company.com', password: 'Passw0rd!' })
    expect(callsTo('GET /api/auth/me')[0].authorization).toBe('Bearer tok-1')
    expect(path(app)).toBe('/')
    expect(authUserId()).toBe(21)
    expect(readApiSession()).toMatchObject({ token: 'tok-1', user: { id: 21, name: '測試員', role: 'manager', department: 'hr' } })
  })

  it('登入後回到原本要去的頁面', async () => {
    routes['POST /api/auth/login'] = ok(loginData())
    const app = await mountLogin('/login', { state: { from: '/announcements?tab=mine' } })
    await signIn('tester@company.com', 'Passw0rd!')
    expect(path(app)).toBe('/announcements?tab=mine')
  })

  it('欄位沒填或 Email 格式不對時不送出', async () => {
    await mountLogin('/login')
    await click(byText('登入'))
    expect(fieldError('Email')).toBe('請輸入 Email')
    expect(fieldError('密碼')).toBe('請輸入密碼')
    await type(field('Email'), 'tester')
    await type(field('密碼'), 'x')
    await click(byText('登入'))
    expect(fieldError('Email')).toContain('Email 格式不正確')
    expect(callsTo('POST /api/auth/login')).toHaveLength(0)
  })

  it('Email 或密碼錯誤：清空密碼並提示，不登入', async () => {
    routes['POST /api/auth/login'] = fail(401, 'Invalid email or password')
    const app = await mountLogin('/login')
    await signIn('tester@company.com', 'wrong')
    expect(path(app)).toBe('/login')
    expect(authUserId()).toBeNull()
    expect(banners()[0]).toContain('Email 或密碼錯誤')
    expect(fieldError('密碼')).toBe('Email 或密碼錯誤，請重新輸入')
    expect(field('密碼').value).toBe('')
    expect(field('Email').value).toBe('tester@company.com')
    expect(localStorage.getItem(API_SESSION_KEY)).toBeNull()
  })

  it.each([
    [423, 'ACCOUNT_LOCKED', '帳號已暫時鎖定'],
    [403, undefined, '帳號已停用'],
    [429, undefined, '嘗試次數過多'],
    [500, undefined, '登入失敗'],
  ])('後端回 %i 時顯示對應的提示', async (status, code, title) => {
    routes['POST /api/auth/login'] = fail(status, 'x', code)
    const app = await mountLogin('/login')
    await signIn('tester@company.com', 'Passw0rd!')
    expect(banners()[0]).toContain(title)
    expect(path(app)).toBe('/login')
    expect(authUserId()).toBeNull()
  })

  it('連不上後端時提示，輸入保留', async () => {
    routes['POST /api/auth/login'] = 'network'
    await mountLogin('/login')
    await signIn('tester@company.com', 'Passw0rd!')
    expect(banners()[0]).toContain('無法連線到伺服器')
    expect(field('密碼').value).toBe('Passw0rd!')
  })

  it('密碼正確但取不到登入者時不登入', async () => {
    routes['POST /api/auth/login'] = ok(loginData())
    routes['GET /api/auth/me'] = fail(500, 'Internal server error')
    const app = await mountLogin('/login')
    await signIn('tester@company.com', 'Passw0rd!')
    expect(path(app)).toBe('/login')
    expect(authUserId()).toBeNull()
    expect(readApiSession()).toBeNull()
  })

  it('已登入的人打開登入頁直接導走，並向後端確認登入憑證', async () => {
    writeApiSession({
      token: 'tok-0',
      expiresAt: Date.now() + 60_000,
      user: { id: 21, name: '舊名字', role: 'employee', department: 'it' },
    })
    const app = await mountLogin('/login', { signedInAs: 21 })
    await settle()
    expect(path(app)).toBe('/')
    expect(authUserId()).toBe(21)
    expect(callsTo('GET /api/auth/me')[0].authorization).toBe('Bearer tok-0')
    // 後端的姓名、角色、部門比存下來的新：更新存檔
    expect(readApiSession()?.user).toEqual({ id: 21, name: '測試員', role: 'manager', department: 'hr' })
  })

  it('重新整理後後端不再接受登入憑證（401）時登出', async () => {
    routes['GET /api/auth/me'] = fail(401, 'Invalid or expired access token')
    writeApiSession({ token: 'tok-0', expiresAt: Date.now() + 60_000, user: { id: 21, name: '測試員', role: 'manager', department: 'hr' } })
    const app = await mountLogin('/login', { signedInAs: 21 })
    await settle()
    expect(authUserId()).toBeNull()
    expect(readApiSession()).toBeNull()
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
    expect(path(app)).toBe('/')
  })

  it('連不上後端時沿用存下來的登入憑證', async () => {
    routes['GET /api/auth/me'] = 'network'
    writeApiSession({ token: 'tok-0', expiresAt: Date.now() + 60_000, user: { id: 21, name: '測試員', role: 'manager', department: 'hr' } })
    await mountLogin('/login', { signedInAs: 21 })
    await settle()
    expect(authUserId()).toBe(21)
  })

  it('登入憑證已到期時視為未登入，顯示登入表單', async () => {
    writeApiSession({ token: 'tok-0', expiresAt: Date.now() - 1, user: { id: 21, name: '測試員', role: 'manager', department: 'hr' } })
    const app = await mountLogin('/login', { signedInAs: 21 })
    expect(authUserId()).toBeNull()
    expect(path(app)).toBe('/login')
    expect(field('Email')).toBeTruthy()
    expect(calls).toHaveLength(0)
  })

  it('示範模式的 mock 使用者 id 不算登入', async () => {
    await mountLogin('/login', { signedInAs: 9 })
    expect(authUserId()).toBeNull()
  })
})

describe('First sign-in password change (backend API)', () => {
  async function toChangePassword(state?: unknown) {
    routes['POST /api/auth/login'] = ok(loginData(true))
    const app = await mountLogin('/login', { state })
    await signIn('tester@company.com', 'Init1234!')
    return app
  }

  async function changeTo(next: string, confirm = next) {
    await type(field('新密碼 *'), next)
    await type(field('確認新密碼 *'), confirm)
    await click(byText('變更密碼並登入'))
    await settle()
  }

  it('後端要求先改密碼時到強制改密碼頁，還不算登入', async () => {
    const app = await toChangePassword()
    expect(path(app)).toBe('/login/change-password')
    expect(pageText()).toContain('首次登入須變更密碼')
    expect(pageText()).toContain('帳號：tester@company.com')
    expect(authUserId()).toBeNull()
    expect(readApiSession()).toBeNull()
    expect(callsTo('GET /api/auth/me')).toHaveLength(0)
  })

  it('改完密碼後登入並回到原本要去的頁面', async () => {
    routes['PUT /api/auth/password'] = { status: 204 }
    const app = await toChangePassword({ from: '/calendar' })
    await changeTo('NewPassw0rd!')

    const put = callsTo('PUT /api/auth/password')[0]
    expect(put.body).toEqual({ current_password: 'Init1234!', new_password: 'NewPassw0rd!' })
    expect(put.authorization).toBe('Bearer tok-1')
    expect(path(app)).toBe('/calendar')
    expect(authUserId()).toBe(21)
    expect(readApiSession()).toMatchObject({ token: 'tok-1', user: { id: 21 } })
  })

  it('新密碼不符合規則、與目前密碼相同或兩次不一致時不送出', async () => {
    await toChangePassword()
    await changeTo('short')
    expect(fieldError('新密碼 *')).toBeTruthy()
    await changeTo('Init1234!')
    expect(banners().join()).toContain('不可與前 3 次密碼相同')
    await changeTo('NewPassw0rd!', 'NewPassw0rd?')
    expect(fieldError('確認新密碼 *')).toBe('兩次輸入的新密碼不一致')
    expect(callsTo('PUT /api/auth/password')).toHaveLength(0)
  })

  it('後端變更失敗時停在原頁並提示，可以再試', async () => {
    routes['PUT /api/auth/password'] = 'network'
    const app = await toChangePassword()
    await changeTo('NewPassw0rd!')
    expect(path(app)).toBe('/login/change-password')
    expect(banners().join()).toContain('無法連線到伺服器')
    expect(authUserId()).toBeNull()

    routes['PUT /api/auth/password'] = { status: 204 }
    await click(byText('變更密碼並登入'))
    await settle()
    expect(authUserId()).toBe(21)
  })

  it('token 已失效（401）時回登入頁說明逾時', async () => {
    routes['PUT /api/auth/password'] = fail(401, 'Invalid or expired access token')
    const app = await toChangePassword({ from: '/calendar' })
    await changeTo('NewPassw0rd!')
    expect(path(app)).toBe('/login')
    expect(banners()[0]).toContain('操作逾時')
    expect(app.router.state.location.state).toMatchObject({ from: '/calendar' })
  })

  it('密碼已改好但取不到登入者時，回登入頁提醒用新密碼登入', async () => {
    routes['PUT /api/auth/password'] = { status: 204 }
    routes['GET /api/auth/me'] = 'network'
    const app = await toChangePassword()
    await changeTo('NewPassw0rd!')
    expect(path(app)).toBe('/login')
    expect(banners()[0]).toContain('密碼已更新')
    expect(authUserId()).toBeNull()
  })

  it('「登出」丟棄暫存的登入並回登入頁', async () => {
    const app = await toChangePassword()
    await click(byText('登出'))
    expect(path(app)).toBe('/login')
    // 暫存已丟棄：直接再開強制改密碼頁會被導回登入頁
    const again = await mountLogin('/login/change-password')
    expect(path(again)).toBe('/login')
  })

  it('重新整理後暫存的登入不在了：回登入頁說明逾時', async () => {
    const app = await mountLogin('/login/change-password', { state: { from: '/calendar' } })
    expect(path(app)).toBe('/login')
    expect(banners()[0]).toContain('操作逾時')
    expect(app.router.state.location.state).toMatchObject({ from: '/calendar' })
  })
})
