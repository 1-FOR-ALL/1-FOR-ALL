// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { API_SESSION_KEY, forgetApiSessionInPage, readApiSession, writeApiSession } from '../../../auth/apiSession'
import type { EmployeeDto } from '../../../auth/authApi'
import { AUTH_STORAGE_KEY } from '../../../auth/AuthProvider'
import { forgetSignOutInPage } from '../../../auth/signOutMarker'
import { clearPendingSignIn, getPendingSignIn, setPendingSignIn } from '../data/pendingSignIn'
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
/** 回應也可以是函式：依請求內容決定，用來模擬有狀態的後端（例如密碼已經改掉） */
type Route = Reply | ((call: Call) => Reply)
interface Call {
  route: string
  body: unknown
  authorization: string | undefined
}

let routes: Record<string, Route>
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
    const call: Call = {
      route,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      authorization: headers?.Authorization,
    }
    calls.push(call)
    const configured = routes[route]
    if (!configured) throw new Error(`測試沒有設定 ${route} 的回應`)
    const reply = typeof configured === 'function' ? configured(call) : configured
    if (reply === 'network') throw new TypeError('Failed to fetch')
    return new Response(reply.status === 204 ? null : JSON.stringify(reply.body), { status: reply.status })
  })
})

afterEach(() => {
  unmountLogin()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

/** 另一位後端員工：其他分頁登入時用，憑證是 tok-b */
const otherEmployee: EmployeeDto = { ...employee, id: '22', name: '另一位', job_grade: 'staff', department: 'it' }
const otherSession = () =>
  JSON.stringify({ token: 'tok-b', expiresAt: Date.now() + 600_000, user: { id: 22, name: '另一位', role: 'employee', department: 'it' } })
const storageEvent = () => window.dispatchEvent(new StorageEvent('storage', { key: API_SESSION_KEY, storageArea: localStorage }))
/** 其他分頁登入另一位；notify 為 false 時 storage 事件還沒送到這個頁面 */
function otherTabSignsIn(notify = true) {
  localStorage.setItem(API_SESSION_KEY, otherSession())
  if (notify) storageEvent()
}
function otherTabSignsOut() {
  localStorage.removeItem(API_SESSION_KEY)
  storageEvent()
}
/** 只執行一次的動作：假後端的回應函式用它在「這次請求還沒回來」時模擬其他分頁的操作 */
function once(action: () => void) {
  let done = false
  return () => {
    if (done) return
    done = true
    action()
  }
}
/** 假後端：tok-b 來問登入者時回另一位，其他照 reply */
const meFor =
  (before: () => void, reply: Reply = ok(employee)): Route =>
  (call) => {
    if (call.authorization === 'Bearer tok-b') return ok(otherEmployee)
    before()
    return reply
  }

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
    // 後端只比對目前的密碼：提示與規則面板都寫「不可與目前密碼相同」
    expect(banners().join()).toContain('不可與目前密碼相同')
    expect(pageText()).not.toContain('前 3 次')
    expect(document.querySelector('[data-rule="history"]')?.textContent).toContain('不可與目前密碼相同')
    expect(document.querySelector('[data-rule="history"]')?.getAttribute('data-state')).toBe('unmet')
    await changeTo('NewPassw0rd!', 'NewPassw0rd?')
    expect(fieldError('確認新密碼 *')).toBe('兩次輸入的新密碼不一致')
    expect(callsTo('PUT /api/auth/password')).toHaveLength(0)
  })

  it('後端明確拒絕變更（400）時停在原頁並提示，可以再試', async () => {
    routes['PUT /api/auth/password'] = fail(400, 'Current password is incorrect')
    const app = await toChangePassword()
    await changeTo('NewPassw0rd!')
    expect(path(app)).toBe('/login/change-password')
    expect(banners().join()).toContain('無法變更密碼')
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

  it('變更密碼的回應中斷：提示無法確認、不能重送，返回登入時帶著原本的頁面', async () => {
    // 後端可能已經存下新密碼，回應在途中斷線
    routes['PUT /api/auth/password'] = 'network'
    const app = await toChangePassword({ from: '/calendar' })
    await changeTo('NewPassw0rd!')
    expect(path(app)).toBe('/login/change-password')
    expect(banners().join()).toContain('無法確認密碼是否已變更')
    expect(pageText()).toContain('先用新密碼登入')
    expect(pageText()).not.toContain('密碼尚未變更')
    expect(authUserId()).toBeNull()
    // 原本的表單不能再送：欄位停用、沒有送出鈕
    expect(field('新密碼 *').disabled).toBe(true)
    expect(field('確認新密碼 *').disabled).toBe(true)
    expect(document.querySelector('button[type="submit"]')).toBeNull()
    expect(callsTo('PUT /api/auth/password')).toHaveLength(1)

    await click(byText('返回登入'))
    expect(path(app)).toBe('/login')
    expect(app.router.state.location.state).toMatchObject({ from: '/calendar' })
    // 用新密碼登入，回到原本要去的頁面
    routes['POST /api/auth/login'] = ok(loginData())
    await signIn('tester@company.com', 'NewPassw0rd!')
    expect(callsTo('POST /api/auth/login').at(-1)?.body).toEqual({ email: 'tester@company.com', password: 'NewPassw0rd!' })
    expect(path(app)).toBe('/calendar')
    expect(authUserId()).toBe(21)
  })

  it.each([500, 502, 504])('後端已存下新密碼、卻回 %i：提示無法確認、不能重送，用新密碼登入後回到原本的頁面', async (status) => {
    // 有狀態的假後端：收到改密碼時先存下新密碼，再回錯誤；登入時比對目前的密碼
    let currentPassword = 'Init1234!'
    let changed = false
    routes['POST /api/auth/login'] = (call) =>
      (call.body as { password: string }).password === currentPassword ? ok(loginData(!changed)) : fail(401, 'Invalid email or password')
    routes['PUT /api/auth/password'] = (call) => {
      currentPassword = (call.body as { new_password: string }).new_password
      changed = true
      return fail(status, 'Bad gateway')
    }
    const app = await mountLogin('/login', { state: { from: '/calendar' } })
    await signIn('tester@company.com', 'Init1234!')
    await changeTo('NewPassw0rd!')

    expect(path(app)).toBe('/login/change-password')
    expect(banners().join()).toContain('無法確認密碼是否已變更')
    expect(pageText()).toContain('伺服器未能確認結果')
    expect(pageText()).not.toContain('密碼尚未變更')
    expect(authUserId()).toBeNull()
    // 不能再送第二次（原本的密碼已經失效）
    expect(field('新密碼 *').disabled).toBe(true)
    expect(document.querySelector('button[type="submit"]')).toBeNull()
    await act(async () => document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    await settle()
    expect(callsTo('PUT /api/auth/password')).toHaveLength(1)

    await click(byText('返回登入'))
    expect(path(app)).toBe('/login')
    expect(app.router.state.location.state).toMatchObject({ from: '/calendar' })
    await signIn('tester@company.com', 'NewPassw0rd!')
    expect(path(app)).toBe('/calendar')
    expect(authUserId()).toBe(21)
  })

  it('改完密碼、取得登入者的期間登入憑證到期：不寫入過期的憑證，回登入頁提醒用新密碼登入，原本的頁面保留', async () => {
    routes['POST /api/auth/login'] = ok({ ...loginData(true), expires_in: 60 })
    routes['PUT /api/auth/password'] = { status: 204 }
    const app = await mountLogin('/login', { state: { from: '/calendar' } })
    await signIn('tester@company.com', 'Init1234!')
    const now = Date.now()
    // 憑證 60 秒到期，取得登入者的回應 75 秒後才回來（還在用戶端 90 秒的等待上限內）
    routes['GET /api/auth/me'] = () => {
      vi.spyOn(Date, 'now').mockReturnValue(now + 75_000)
      return ok(employee)
    }
    await changeTo('NewPassw0rd!')
    expect(path(app)).toBe('/login')
    expect(banners()[0]).toContain('密碼已更新')
    expect(app.router.state.location.state).toMatchObject({ from: '/calendar' })
    expect(authUserId()).toBeNull()
    expect(localStorage.getItem(API_SESSION_KEY)).toBeNull()
  })

  it('改完密碼、取得登入者的期間其他分頁登入了別人：不用這次的憑證蓋掉', async () => {
    routes['PUT /api/auth/password'] = { status: 204 }
    const other = { token: 'tok-b', expiresAt: Date.now() + 600_000, user: { id: 22, name: '另一位', role: 'employee', department: 'it' } }
    let otherTabSignedIn = false
    routes['GET /api/auth/me'] = (call) => {
      // 另一位的憑證來問時回另一位（共用外框同步成另一位後會向後端確認）
      if (call.authorization === 'Bearer tok-b') return ok({ ...employee, id: '22', name: '另一位', job_grade: 'staff', department: 'it' })
      // 這次改密碼流程的回應回來之前，其他分頁以另一位登入（只發生一次）
      if (!otherTabSignedIn) {
        otherTabSignedIn = true
        localStorage.setItem(API_SESSION_KEY, JSON.stringify(other))
        window.dispatchEvent(new StorageEvent('storage', { key: API_SESSION_KEY, storageArea: localStorage }))
      }
      return ok(employee)
    }
    await toChangePassword({ from: '/calendar' })
    await changeTo('NewPassw0rd!')
    expect(JSON.parse(localStorage.getItem(API_SESSION_KEY)!)).toMatchObject({ token: 'tok-b', user: { id: 22 } })
    expect(authUserId()).toBe(22)
  })

  it('送出改密碼、後端還沒回應時其他分頁登入了別人：不蓋掉對方，留在原頁說明密碼已更新，按「繼續」才離開', async () => {
    routes['PUT /api/auth/password'] = ((run) => () => (run(), { status: 204 }))(once(() => otherTabSignsIn()))
    routes['GET /api/auth/me'] = meFor(() => {})
    const app = await toChangePassword({ from: '/calendar' })
    await changeTo('NewPassw0rd!')
    expect(JSON.parse(localStorage.getItem(API_SESSION_KEY)!)).toMatchObject({ token: 'tok-b', user: { id: 22 } })
    expect(authUserId()).toBe(22)
    // 不會沒有提示就被帶走：使用者看得到密碼已經改好
    expect(path(app)).toBe('/login/change-password')
    expect(banners()[0]).toContain('密碼已更新')
    expect(pageText()).toContain('這次不會自動登入')
    await click(byText('繼續'))
    await settle()
    expect(path(app)).toBe('/calendar')
    expect(authUserId()).toBe(22)
  })

  it('取得登入者的期間其他分頁登入了別人：同樣留在原頁說明密碼已更新', async () => {
    routes['PUT /api/auth/password'] = { status: 204 }
    routes['GET /api/auth/me'] = meFor(once(() => otherTabSignsIn()))
    const app = await toChangePassword()
    await changeTo('NewPassw0rd!')
    expect(path(app)).toBe('/login/change-password')
    expect(banners()[0]).toContain('密碼已更新')
    expect(authUserId()).toBe(22)
  })

  it('等待期間其他分頁登入又登出：不把這次的人登入回來，按「繼續」回登入頁用新密碼登入', async () => {
    routes['PUT /api/auth/password'] = { status: 204 }
    routes['GET /api/auth/me'] = meFor(
      once(() => {
        otherTabSignsIn()
        otherTabSignsOut()
      }),
    )
    const app = await toChangePassword({ from: '/calendar' })
    await changeTo('NewPassw0rd!')
    expect(localStorage.getItem(API_SESSION_KEY)).toBeNull()
    expect(authUserId()).toBeNull()
    expect(path(app)).toBe('/login/change-password')
    expect(banners()[0]).toContain('密碼已更新')
    await click(byText('繼續'))
    await settle()
    expect(path(app)).toBe('/login')
    expect(banners()[0]).toContain('密碼已更新')
    expect(app.router.state.location.state).toMatchObject({ from: '/calendar' })
  })

  it('瀏覽器從往返快取還原整頁：表單失效，帶著原本的頁面回登入頁', async () => {
    const app = await toChangePassword({ from: '/calendar' })
    await type(field('新密碼 *'), 'NewPassw0rd!')
    await act(async () => {
      const event = new Event('pageshow')
      Object.defineProperty(event, 'persisted', { value: true })
      window.dispatchEvent(event)
    })
    expect(path(app)).toBe('/login')
    expect(banners()[0]).toContain('操作逾時')
    expect(app.router.state.location.state).toMatchObject({ from: '/calendar' })
    expect(getPendingSignIn()).toBeNull()
    // 一般載入的 pageshow（不是從快取還原）不受影響
    const again = await toChangePassword()
    await act(async () => window.dispatchEvent(new Event('pageshow')))
    expect(path(again)).toBe('/login/change-password')
  })

  it('暫時的憑證在送出前已到期：不呼叫改密碼 API，回登入頁說明逾時', async () => {
    // 就算這時連不上後端，也不會被說成「無法確認是否已變更」
    routes['PUT /api/auth/password'] = 'network'
    const app = await toChangePassword({ from: '/calendar' })
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3_700_000)
    await changeTo('NewPassw0rd!')
    expect(callsTo('PUT /api/auth/password')).toHaveLength(0)
    expect(path(app)).toBe('/login')
    expect(banners()[0]).toContain('操作逾時')
    expect(app.router.state.location.state).toMatchObject({ from: '/calendar' })
  })

  it('按上一頁再按下一頁：暫存已清掉，要重新登入', async () => {
    const app = await toChangePassword({ from: '/calendar' })
    expect(path(app)).toBe('/login/change-password')
    await act(async () => {
      await app.router.navigate(-1)
    })
    expect(path(app)).toBe('/login')
    await act(async () => {
      await app.router.navigate(1)
    })
    await settle()
    expect(path(app)).toBe('/login')
    expect(banners()[0]).toContain('操作逾時')
    expect(callsTo('PUT /api/auth/password')).toHaveLength(0)
  })

  it('改密碼頁開著時，直接重開改密碼網址也要重新登入', async () => {
    await toChangePassword()
    const again = await mountLogin('/login/change-password', { keepAuth: true })
    expect(path(again)).toBe('/login')
    expect(banners()[0]).toContain('操作逾時')
  })

  it('StrictMode（開發模式）下首次登入仍能進入改密碼頁並完成', async () => {
    routes['POST /api/auth/login'] = ok(loginData(true))
    routes['PUT /api/auth/password'] = { status: 204 }
    const app = await mountLogin('/login', { strict: true, state: { from: '/calendar' } })
    await signIn('tester@company.com', 'Init1234!')
    expect(path(app)).toBe('/login/change-password')
    expect(pageText()).toContain('帳號：tester@company.com')
    await changeTo('NewPassw0rd!')
    expect(path(app)).toBe('/calendar')
    expect(authUserId()).toBe(21)
  })

  it('舊流程較晚的清除不會清掉之後重新登入的暫存', () => {
    const first = { email: 'a@company.com', currentPassword: 'a', token: 't-a', expiresAt: Date.now() + 60_000 }
    const second = { ...first, token: 't-b' }
    setPendingSignIn(first)
    setPendingSignIn(second)
    clearPendingSignIn(first)
    expect(getPendingSignIn()).toBe(second)
    clearPendingSignIn(second)
    expect(getPendingSignIn()).toBeNull()
  })
})

describe('Sign-in page (backend API): 取得登入者失敗', () => {
  it('登入成功但取得登入者回 401：提示登入憑證失效，不說密碼錯誤，也不清空密碼', async () => {
    routes['POST /api/auth/login'] = ok(loginData())
    routes['GET /api/auth/me'] = fail(401, 'Invalid or expired access token')
    const app = await mountLogin('/login')
    await signIn('tester@company.com', 'Passw0rd!')
    expect(banners()[0]).toContain('登入憑證已失效')
    expect(pageText()).not.toContain('Email 或密碼錯誤')
    expect(fieldError('密碼')).toBeFalsy()
    expect(field('密碼').value).toBe('Passw0rd!')
    expect(path(app)).toBe('/login')
    expect(authUserId()).toBeNull()
    expect(readApiSession()).toBeNull()
    expect(localStorage.getItem(API_SESSION_KEY)).toBeNull()
  })

  it('登入 API 回 401 時仍顯示帳密錯誤，不會去取登入者', async () => {
    routes['POST /api/auth/login'] = fail(401, 'Invalid email or password')
    await mountLogin('/login')
    await signIn('tester@company.com', 'wrong')
    expect(banners()[0]).toContain('Email 或密碼錯誤')
    expect(callsTo('GET /api/auth/me')).toHaveLength(0)
    expect(authUserId()).toBeNull()
  })

  it('取得登入者的期間登入憑證到期：不寫入過期的憑證，留在登入頁並保留原本要去的頁面', async () => {
    routes['POST /api/auth/login'] = ok({ ...loginData(), expires_in: 60 })
    const now = Date.now()
    routes['GET /api/auth/me'] = () => {
      vi.spyOn(Date, 'now').mockReturnValue(now + 75_000)
      return ok(employee)
    }
    const app = await mountLogin('/login', { state: { from: '/calendar' } })
    await signIn('tester@company.com', 'Passw0rd!')
    expect(path(app)).toBe('/login')
    expect(banners()[0]).toContain('登入憑證已失效')
    expect(app.router.state.location.state).toMatchObject({ from: '/calendar' })
    expect(authUserId()).toBeNull()
    expect(localStorage.getItem(API_SESSION_KEY)).toBeNull()
    expect(field('密碼').value).toBe('Passw0rd!')
  })

  it.each([
    ['一般登入', false],
    ['須先改密碼', true],
  ])('登入回應缺少有效期限（%s）：不寫入憑證、不跳頁，提示格式不正確', async (_name, mustChange) => {
    const withoutExpiry: Record<string, unknown> = loginData(mustChange)
    delete withoutExpiry.expires_in
    routes['POST /api/auth/login'] = ok(withoutExpiry)
    const app = await mountLogin('/login', { state: { from: '/calendar' } })
    await signIn('tester@company.com', 'Passw0rd!')
    expect(path(app)).toBe('/login')
    expect(banners()[0]).toContain('登入失敗')
    expect(pageText()).toContain('伺服器回應的格式不正確')
    expect(authUserId()).toBeNull()
    expect(localStorage.getItem(API_SESSION_KEY)).toBeNull()
    expect(getPendingSignIn()).toBeNull()
    expect(callsTo('GET /api/auth/me')).toHaveLength(0)
    expect(app.router.state.location.state).toMatchObject({ from: '/calendar' })
  })

  it.each([
    ['字串', '3600', false],
    ['字串', '3600', true],
    ['0', 0, false],
    ['負數', -60, true],
  ])('登入回應的有效期限是%s（%s，須先改密碼：%s）：視為格式不正確，不寫入憑證、不跳頁', async (_name, expiresIn, mustChange) => {
    routes['POST /api/auth/login'] = ok({ ...loginData(mustChange), expires_in: expiresIn })
    const app = await mountLogin('/login')
    await signIn('tester@company.com', 'Passw0rd!')
    expect(path(app)).toBe('/login')
    expect(pageText()).toContain('伺服器回應的格式不正確')
    expect(authUserId()).toBeNull()
    expect(localStorage.getItem(API_SESSION_KEY)).toBeNull()
    expect(getPendingSignIn()).toBeNull()
    expect(callsTo('GET /api/auth/me')).toHaveLength(0)
  })

  it('取得登入者時連不上：提示無法連線，維持未登入', async () => {
    routes['POST /api/auth/login'] = ok(loginData())
    routes['GET /api/auth/me'] = 'network'
    await mountLogin('/login')
    await signIn('tester@company.com', 'Passw0rd!')
    expect(banners()[0]).toContain('無法連線到伺服器')
    expect(authUserId()).toBeNull()
    expect(readApiSession()).toBeNull()
  })
})

describe('Forgot password (backend API)', () => {
  it('登入頁的「忘記密碼？」：請聯絡管理員，不進示範的重設流程', async () => {
    const app = await mountLogin('/login', { state: { from: '/calendar' } })
    await click(byText('忘記密碼？'))
    expect(path(app)).toBe('/forgot-password')
    expect(pageText()).toContain('請聯絡管理員協助重設密碼')
    expect(document.querySelector('input')).toBeNull()
    await click(byText('返回登入'))
    expect(path(app)).toBe('/login')
    expect(app.router.state.location.state).toMatchObject({ from: '/calendar' })
  })

  it.each(['/forgot-password', '/forgot-password/sent', '/forgot-password/mail', '/reset-password?token=t1'])(
    '直接開啟 %s：一樣請聯絡管理員',
    async (url) => {
      await mountLogin(url)
      expect(pageText()).toContain('請聯絡管理員協助重設密碼')
      expect(pageText()).not.toContain('示範')
      expect(document.querySelector('input')).toBeNull()
    },
  )

  it('沒有設定後端網址（示範模式）時，忘記密碼仍是原本的表單，示範帳號可以建立重設連結', async () => {
    vi.unstubAllEnvs()
    const app = await mountLogin('/forgot-password')
    expect(pageText()).not.toContain('請聯絡管理員協助重設密碼')
    await type(field('公司 Email *'), 'xiaoming.wang@company.com')
    await click(byText('建立示範重設連結'))
    expect(path(app)).toBe('/forgot-password/sent')
  })
})

describe('Sign-in page (backend API): 等待期間其他分頁改了登入狀態', () => {
  it('取得登入者的期間其他分頁登入了別人、事件還沒送到：不蓋掉對方的憑證，事件送到後跟著以對方進入', async () => {
    routes['POST /api/auth/login'] = ok(loginData())
    routes['GET /api/auth/me'] = meFor(once(() => otherTabSignsIn(false)))
    const app = await mountLogin('/login')
    await signIn('tester@company.com', 'Passw0rd!')
    expect(JSON.parse(localStorage.getItem(API_SESSION_KEY)!)).toMatchObject({ token: 'tok-b', user: { id: 22 } })
    expect(authUserId()).not.toBe(21)
    await act(async () => void storageEvent())
    await settle()
    expect(authUserId()).toBe(22)
    expect(path(app)).toBe('/')
    expect(JSON.parse(localStorage.getItem(API_SESSION_KEY)!)).toMatchObject({ token: 'tok-b' })
  })

  it('登入請求還沒回應時其他分頁登入了別人：這個頁面以對方進入，這次的登入不寫入', async () => {
    routes['POST /api/auth/login'] = ((run) => () => (run(), ok(loginData())))(once(() => otherTabSignsIn()))
    routes['GET /api/auth/me'] = meFor(() => {})
    const app = await mountLogin('/login')
    await signIn('tester@company.com', 'Passw0rd!')
    expect(authUserId()).toBe(22)
    expect(path(app)).toBe('/')
    expect(JSON.parse(localStorage.getItem(API_SESSION_KEY)!)).toMatchObject({ token: 'tok-b', user: { id: 22 } })
  })

  it('等待期間其他分頁登入又登出：不登入，留在登入頁請使用者重新登入，輸入保留', async () => {
    routes['POST /api/auth/login'] = ok(loginData())
    routes['GET /api/auth/me'] = meFor(
      once(() => {
        otherTabSignsIn()
        otherTabSignsOut()
      }),
    )
    const app = await mountLogin('/login', { state: { from: '/calendar' } })
    await signIn('tester@company.com', 'Passw0rd!')
    expect(path(app)).toBe('/login')
    expect(authUserId()).toBeNull()
    expect(localStorage.getItem(API_SESSION_KEY)).toBeNull()
    expect(banners()[0]).toContain('登入狀態已在其他分頁變更')
    expect(field('Email').value).toBe('tester@company.com')
    expect(app.router.state.location.state).toMatchObject({ from: '/calendar' })
  })
})

describe('複查 ea42411 的意見（ke）', () => {
  const realStorage = window.localStorage
  /** 讓 localStorage 對登入憑證那個鍵的指定操作拋錯，其他照常；回傳還原的函式 */
  function breakStorage(methods: ('getItem' | 'setItem')[]) {
    const broken = new Proxy(realStorage, {
      get(target, property) {
        if (typeof property === 'string' && (methods as string[]).includes(property)) {
          return (name: string, ...rest: string[]) => {
            if (name === API_SESSION_KEY) throw new DOMException('blocked', 'SecurityError')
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
  const stored = () => JSON.parse(realStorage.getItem(API_SESSION_KEY) ?? 'null') as { token: string } | null
  async function changeTo(next: string) {
    await type(field('新密碼 *'), next)
    await type(field('確認新密碼 *'), next)
    await click(byText('變更密碼並登入'))
    await settle()
  }

  it('1a：停在改密碼頁時其他分頁登入了別人：改完密碼不蓋掉對方，說明密碼已更新', async () => {
    routes['POST /api/auth/login'] = ok(loginData(true))
    routes['PUT /api/auth/password'] = { status: 204 }
    routes['GET /api/auth/me'] = meFor(() => {})
    const app = await mountLogin('/login', { state: { from: '/calendar' } })
    await signIn('tester@company.com', 'Init1234!')
    expect(path(app)).toBe('/login/change-password')
    // 還沒送出新密碼，其他分頁以另一位登入
    await act(async () => otherTabSignsIn())
    await settle()
    await changeTo('NewPassw0rd!')
    expect(callsTo('PUT /api/auth/password')).toHaveLength(1)
    expect(stored()).toMatchObject({ token: 'tok-b' })
    expect(authUserId()).toBe(22)
    expect(path(app)).toBe('/login/change-password')
    expect(banners()[0]).toContain('密碼已更新')
    expect(pageText()).toContain('這次不會自動登入')
  })

  it('1b：登入請求還沒回應時其他分頁登入又登出、後端要求先改密碼：不進改密碼流程，留在登入頁', async () => {
    routes['POST /api/auth/login'] = ((run) => () => (run(), ok(loginData(true))))(
      once(() => {
        otherTabSignsIn()
        otherTabSignsOut()
      }),
    )
    const app = await mountLogin('/login', { state: { from: '/calendar' } })
    await signIn('tester@company.com', 'Init1234!')
    expect(path(app)).toBe('/login')
    expect(banners()[0]).toContain('登入狀態已在其他分頁變更')
    expect(getPendingSignIn()).toBeNull()
    expect(field('Email').value).toBe('tester@company.com')
  })

  it('2：共用的登入憑證暫時讀不到（寫得進去）：無法確認有沒有人登入，不寫入、不蓋掉其他分頁的登入', async () => {
    routes['POST /api/auth/login'] = ok(loginData())
    const app = await mountLogin('/login')
    const restore = breakStorage(['getItem'])
    // 讀不到的期間其他分頁登入了另一位，事件還沒送到這個頁面
    realStorage.setItem(API_SESSION_KEY, otherSession())
    await signIn('tester@company.com', 'Passw0rd!')
    await act(async () => new Promise<void>((resolve) => setTimeout(resolve, 700)))
    expect(stored()).toMatchObject({ token: 'tok-b' })
    expect(authUserId()).not.toBe(21)
    expect(path(app)).toBe('/login')
    expect(banners()[0]).toContain('暫時無法確認登入狀態')
    expect(field('Email').value).toBe('tester@company.com')
    restore()
  })

  it('2：本機儲存整個被封鎖（讀寫都不行）：照常登入，只在這個頁面有效', async () => {
    routes['POST /api/auth/login'] = ok(loginData())
    const app = await mountLogin('/login')
    const spy = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    await signIn('tester@company.com', 'Passw0rd!')
    await act(async () => new Promise<void>((resolve) => setTimeout(resolve, 700)))
    expect(authUserId()).toBe(21)
    expect(path(app)).toBe('/')
    spy.mockRestore()
    expect(stored()).toBeNull()
  })

  it('3：密碼已改好、取不到登入者，同時其他分頁登入了別人：留在原頁說明密碼已更新，不直接被帶走', async () => {
    routes['POST /api/auth/login'] = ok(loginData(true))
    routes['PUT /api/auth/password'] = { status: 204 }
    routes['GET /api/auth/me'] = meFor(
      once(() => otherTabSignsIn()),
      'network',
    )
    const app = await mountLogin('/login', { state: { from: '/calendar' } })
    await signIn('tester@company.com', 'Init1234!')
    await changeTo('NewPassw0rd!')
    expect(stored()).toMatchObject({ token: 'tok-b' })
    expect(authUserId()).toBe(22)
    expect(path(app)).toBe('/login/change-password')
    expect(banners()[0]).toContain('密碼已更新')
    expect(pageText()).toContain('這次不會自動登入')
  })

  const longer = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 700)))

  it('開始時讀不到共用憑證、回應前恢復，其他分頁已登入別人、後端要求先改密碼：不進改密碼流程', async () => {
    const app = await mountLogin('/login', { state: { from: '/calendar' } })
    const restore = breakStorage(['getItem'])
    // 讀不到的期間其他分頁登入了另一位，事件還沒送到；登入回應回來前恢復讀取
    realStorage.setItem(API_SESSION_KEY, otherSession())
    routes['POST /api/auth/login'] = ((run) => () => (run(), ok(loginData(true))))(once(() => restore()))
    await signIn('tester@company.com', 'Init1234!')
    await longer()
    expect(path(app)).toBe('/login')
    expect(banners()[0]).toContain('登入狀態已在其他分頁變更')
    expect(getPendingSignIn()).toBeNull()
    expect(stored()).toMatchObject({ token: 'tok-b' })
  })

  it('後端要求先改密碼、共用憑證一直讀不到（寫得進去）：無法確認，不進改密碼流程', async () => {
    routes['POST /api/auth/login'] = ok(loginData(true))
    const app = await mountLogin('/login')
    const restore = breakStorage(['getItem'])
    await signIn('tester@company.com', 'Init1234!')
    await longer()
    expect(path(app)).toBe('/login')
    expect(banners()[0]).toContain('暫時無法確認登入狀態')
    expect(getPendingSignIn()).toBeNull()
    restore()
  })

  it('監看開始時讀不到共用憑證；密碼已改好、取不到登入者，其他分頁已登入別人（事件還沒送到）：留在原頁說明密碼已更新', async () => {
    routes['PUT /api/auth/password'] = { status: 204 }
    const app = await mountLogin('/login', { state: { from: '/calendar' } })
    const restore = breakStorage(['getItem'])
    // 送出登入時讀不到（還沒有人登入）；登入回應回來前恢復讀取，照常進改密碼頁
    routes['POST /api/auth/login'] = ((run) => () => (run(), ok(loginData(true))))(once(() => restore()))
    await signIn('tester@company.com', 'Init1234!')
    await longer()
    expect(path(app)).toBe('/login/change-password')
    // 取得登入者的回應回來前，其他分頁登入了另一位，事件還沒送到；這次取登入者失敗
    routes['GET /api/auth/me'] = meFor(
      once(() => otherTabSignsIn(false)),
      'network',
    )
    await changeTo('NewPassw0rd!')
    await longer()
    expect(stored()).toMatchObject({ token: 'tok-b' })
    expect(path(app)).toBe('/login/change-password')
    expect(banners()[0]).toContain('密碼已更新')
    expect(pageText()).toContain('這次不會自動登入')
  })

  it('改密碼成功、取到登入者後共用憑證一直讀不到（寫得進去）：不寫入，回登入頁說明密碼已更新', async () => {
    routes['POST /api/auth/login'] = ok(loginData(true))
    routes['PUT /api/auth/password'] = { status: 204 }
    const app = await mountLogin('/login', { state: { from: '/calendar' } })
    await signIn('tester@company.com', 'Init1234!')
    expect(path(app)).toBe('/login/change-password')
    const restore = breakStorage(['getItem'])
    await changeTo('NewPassw0rd!')
    await longer()
    expect(stored()).toBeNull()
    expect(authUserId()).toBeNull()
    expect(path(app)).toBe('/login')
    expect(banners()[0]).toContain('密碼已更新')
    expect(app.router.state.location.state).toMatchObject({ from: '/calendar' })
    restore()
  })
})
