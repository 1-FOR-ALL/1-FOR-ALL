// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetApiSessionInPage, tokenFingerprint, writeApiSession } from '../../../auth/apiSession'
import { OUTCOME_UNKNOWN_KEY, forgetPasswordChangesInPage, notifyPasswordChanged } from '../data/passwordApi'
import { LOGIN_STORAGE_KEY } from '../../login/data/loginService'
import { byText, click, dialog, field, go, mainText, memoryStorage, mountAccount, type, type Mounted } from '../test/mountApp'

/*
 * 後端模式（設定了 VITE_API_BASE_URL）的「密碼與隱私」與「變更密碼」：
 * 上次變更時間來自 GET /api/auth/me 的 password_changed_at，變更密碼送到 PUT /api/auth/password；不顯示到期日。
 * fetch 換成假的後端：依「方法 路徑」回應，並記下每次請求。
 */

type Reply = { status: number; body?: unknown } | 'network'
interface Call {
  route: string
  body: unknown
  authorization: string | undefined
}

let routes: Record<string, Reply | ((call: Call) => Reply | Promise<Reply>)>
let calls: Call[]
let app: Mounted

const me = (passwordChangedAt: string | null | undefined): Reply => ({
  status: 200,
  body: {
    message: 'ok',
    data: {
      id: '9',
      name: '王小明',
      job_grade: 'staff',
      department: 'sales',
      ...(passwordChangedAt === undefined ? {} : { password_changed_at: passwordChangedAt }),
    },
  },
})
const callsTo = (route: string) => calls.filter((call) => call.route === route)
const path = () => app.router.state.location.pathname
const banners = () =>
  [...document.querySelectorAll('main [role="alert"]')].map((element) => element.textContent?.replace(/\s+/g, ' ').trim()).join(' | ')
const ruleStates = () =>
  Object.fromEntries(
    [...document.querySelectorAll<HTMLElement>('main [data-rule]')].map((element) => [element.dataset.rule, element.dataset.state]),
  )
/** 等待假後端的回應與之後的畫面更新 */
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)))

/** 延後回應：測試呼叫 resolve 才回應 */
function deferred() {
  let resolve!: (reply: Reply) => void
  const promise = new Promise<Reply>((done) => (resolve = done))
  return { promise, resolve }
}

/** 結果不明：顯示提示，欄位與送出鈕都鎖住，沒有成功對話框 */
function expectOutcomeUnknown() {
  expect(banners()).toContain('無法確認密碼是否已變更')
  expect(banners()).toContain('請不要再用原本的舊密碼送出')
  expect(banners()).not.toContain('請稍後再送出一次')
  expect(byText('送出').hasAttribute('disabled')).toBe(true)
  expect(field('舊密碼 *').disabled).toBe(true)
  expect(dialog()).toBeNull()
}

/** 後端的時間（UTC）換成這台電腦的本地時間，格式同畫面：2026 / 12 / 28 14:35 */
function localText(iso: string) {
  const date = new Date(iso)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()} / ${pad(date.getMonth() + 1)} / ${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

async function open(url: string) {
  app = await mountAccount(url, 9, { storage: memoryStorage() })
  await settle()
}

async function fill(current: string, next: string, confirm = next) {
  await type(field('舊密碼 *'), current)
  await type(field('新密碼 *'), next)
  await type(field('確認新密碼 *'), confirm)
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  forgetApiSessionInPage()
  forgetPasswordChangesInPage()
  routes = {
    'GET /api/auth/me': me('2026-12-01T02:00:00.000Z'),
    // 密碼與隱私頁同時會讀登入紀錄（見 apiLoginRecords.dom.test.tsx），這裡只需要有回應
    'GET /api/auth/me/login-records?limit=7': { status: 200, body: { message: 'ok', data: [] } },
  }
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
    const reply = typeof configured === 'function' ? await configured(call) : configured
    if (reply === 'network') throw new TypeError('Failed to fetch')
    return new Response(reply.status === 204 ? null : JSON.stringify(reply.body), { status: reply.status })
  })
  writeApiSession({
    token: 'tok-9',
    expiresAt: Date.now() + 600_000,
    user: { id: 9, name: '王小明', role: 'employee', department: 'sales' },
  })
})

afterEach(() => {
  app?.unmount()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('Password status (backend)', () => {
  it('shows the last change time from the backend without a due date', async () => {
    await open('/account/security')
    expect(callsTo('GET /api/auth/me')[0].authorization).toBe('Bearer tok-9')
    expect(mainText()).toContain(`上次變更時間：${localText('2026-12-01T02:00:00.000Z')}`)
    expect(mainText()).not.toContain('到期')
    expect(mainText()).not.toContain('每 3 個月')
  })

  it('never changed', async () => {
    routes['GET /api/auth/me'] = me(null)
    await open('/account/security')
    expect(mainText()).toContain('上次變更時間：尚未變更過密碼')
  })

  it('backend without the field', async () => {
    routes['GET /api/auth/me'] = me(undefined)
    await open('/account/security')
    expect(mainText()).toContain('上次變更時間：—')
  })

  it('cannot reach the backend, then retries', async () => {
    routes['GET /api/auth/me'] = 'network'
    await open('/account/security')
    expect(mainText()).toContain('目前無法取得密碼資料，請稍後再試')
    routes['GET /api/auth/me'] = me(null)
    await click(byText('重新讀取'))
    await settle()
    expect(mainText()).toContain('上次變更時間：尚未變更過密碼')
  })

  it('switching back fails to refresh: keeps the old time, says it may be outdated, and retries', async () => {
    await open('/account/security')
    expect(mainText()).toContain(`上次變更時間：${localText('2026-12-01T02:00:00.000Z')}`)
    await go(app.router, '/account/profile')
    await settle()
    routes['GET /api/auth/me'] = 'network'
    const before = callsTo('GET /api/auth/me').length
    await go(app.router, '/account/security')
    await settle()
    expect(callsTo('GET /api/auth/me').length).toBe(before + 1)
    expect(mainText()).toContain(`上次變更時間：${localText('2026-12-01T02:00:00.000Z')}`)
    expect(mainText()).toContain('目前無法取得最新的密碼資料，上次變更時間可能不是最新的')
    routes['GET /api/auth/me'] = me('2026-12-28T06:35:00.000Z')
    await click(byText('重新讀取'))
    await settle()
    expect(mainText()).toContain(`上次變更時間：${localText('2026-12-28T06:35:00.000Z')}`)
    expect(mainText()).not.toContain('可能不是最新的')
  })

  it('does not use the demo password data', async () => {
    localStorage.setItem(LOGIN_STORAGE_KEY, 'not json')
    await open('/account/security')
    expect(mainText()).not.toContain('讀不到密碼資料')
  })
})

describe('Change password (backend)', () => {
  it('rule says not the same as the current password, judged by the typed old password', async () => {
    await open('/account/security/password')
    expect(mainText()).toContain('不可與目前密碼相同')
    expect(mainText()).not.toContain('前 3 次')
    await fill('Passw0rd!', 'Passw0rd!')
    expect(ruleStates().history).toBe('unmet')
    await type(field('新密碼 *'), 'Abcdef1!')
    expect(ruleStates().history).toBe('met')
    await type(field('確認新密碼 *'), 'Passw0rd!')
    await type(field('新密碼 *'), 'Passw0rd!')
    await click(byText('送出'))
    expect(banners()).toContain('尚未符合：不可與目前密碼相同')
    expect(callsTo('PUT /api/auth/password')).toHaveLength(0)
  })

  it('changes the password and refreshes the status page', async () => {
    let changedAt = '2026-12-01T02:00:00.000Z'
    routes['GET /api/auth/me'] = () => me(changedAt)
    routes['PUT /api/auth/password'] = () => {
      changedAt = '2026-12-28T06:35:00.000Z'
      return { status: 204 }
    }
    await open('/account/security')
    await click(byText('變更密碼'))
    await settle()
    await fill('Passw0rd!', 'Abcdef1!')
    await click(byText('送出'))
    await settle()
    expect(callsTo('PUT /api/auth/password')).toEqual([
      {
        route: 'PUT /api/auth/password',
        body: { current_password: 'Passw0rd!', new_password: 'Abcdef1!' },
        authorization: 'Bearer tok-9',
      },
    ])
    expect(dialog()?.textContent).toContain('新密碼已生效，下次登入請使用新密碼。')
    expect(dialog()?.textContent).not.toContain('下次須變更日期')
    // 示範資料沒有被改
    expect(localStorage.getItem(LOGIN_STORAGE_KEY)).toBeNull()
    await click(byText('確定', dialog()!))
    await settle()
    expect(path()).toBe('/account/security')
    expect(mainText()).toContain(`上次變更時間：${localText('2026-12-28T06:35:00.000Z')}`)
    expect(app.signOutCalls()).toBe(0)
  })

  it('wrong old password', async () => {
    routes['PUT /api/auth/password'] = { status: 400, body: { message: 'Current password is incorrect' } }
    await open('/account/security/password')
    await fill('Wrong0rd!', 'Abcdef1!')
    await click(byText('送出'))
    await settle()
    expect(mainText()).toContain('舊密碼錯誤，請重新輸入')
    expect(banners()).toContain('連續輸錯多次，帳號會暫時鎖定')
    expect(dialog()).toBeNull()
  })

  it('validation error from the backend', async () => {
    routes['PUT /api/auth/password'] = {
      status: 400,
      body: { message: 'Validation failed', errors: [{ field: 'new_password', message: 'Too small' }] },
    }
    await open('/account/security/password')
    await fill('Passw0rd!', 'Abcdef1!')
    await click(byText('送出'))
    await settle()
    expect(mainText()).toContain('新密碼未符合密碼規則')
    expect(banners()).toContain('新密碼不符合規則')
  })

  it('new password longer than the backend accepts', async () => {
    await open('/account/security/password')
    const long = 'Abcdef1!' + 'x'.repeat(121)
    await fill('Passw0rd!', long)
    await click(byText('送出'))
    expect(mainText()).toContain('密碼最多 128 個字元')
    expect(callsTo('PUT /api/auth/password')).toHaveLength(0)
  })

  it('connection lost after the backend saved the new password: result unknown, not sent again', async () => {
    // 回應中斷時新密碼其實已存下；就算之後查得到上次變更時間（同一秒內），也不判斷成功或失敗、不讓使用者用舊密碼重送
    let changedAt: string | null = '2026-12-28T06:35:00.100Z'
    routes['GET /api/auth/me'] = () => me(changedAt)
    routes['PUT /api/auth/password'] = () => {
      changedAt = '2026-12-28T06:35:00.900Z'
      return 'network'
    }
    await open('/account/security/password')
    await fill('Passw0rd!', 'Abcdef1!')
    await click(byText('送出'))
    await settle()
    expectOutcomeUnknown()
    await click(byText('送出'))
    await settle()
    expect(callsTo('PUT /api/auth/password')).toHaveLength(1)
  })

  it('another device changed the password and this request failed: does not claim success', async () => {
    // 開表單時是 T1；其他裝置之後改成 T2，這次的請求沒有送到後端
    let changedAt = '2026-12-01T02:00:00.000Z'
    routes['GET /api/auth/me'] = () => me(changedAt)
    await open('/account/security/password')
    await fill('Passw0rd!', 'Abcdef1!')
    changedAt = '2026-12-28T06:35:00.000Z'
    routes['PUT /api/auth/password'] = 'network'
    await click(byText('送出'))
    await settle()
    expectOutcomeUnknown()
    expect(mainText()).not.toContain('新密碼已生效')
  })

  it('gateway error: result unknown, not sent again', async () => {
    routes['PUT /api/auth/password'] = { status: 502, body: { message: 'Bad gateway' } }
    await open('/account/security/password')
    await fill('Passw0rd!', 'Abcdef1!')
    await click(byText('送出'))
    await settle()
    expectOutcomeUnknown()
    expect(callsTo('PUT /api/auth/password')).toHaveLength(1)
  })

  it('leaving while the request is pending and coming back does not send it again', async () => {
    const put = deferred()
    routes['PUT /api/auth/password'] = () => put.promise
    await open('/account/security/password')
    await fill('Passw0rd!', 'Abcdef1!')
    await click(byText('送出'))
    expect(byText('送出中…').hasAttribute('disabled')).toBe(true)
    // 送出中仍可取消離開；再進來時同一個請求還在等，送出鈕維持鎖住
    await click(byText('取消'))
    await settle()
    expect(path()).toBe('/account/security')
    await go(app.router, '/account/security/password')
    await settle()
    expect(byText('送出中…').hasAttribute('disabled')).toBe(true)
    await fill('Passw0rd!', 'Abcdef1!')
    await click(byText('送出中…'))
    expect(callsTo('PUT /api/auth/password')).toHaveLength(1)
    // 原本的請求完成：接手的頁面顯示結果
    routes['GET /api/auth/me'] = me('2026-12-28T06:35:00.000Z')
    put.resolve({ status: 204 })
    await settle()
    expect(dialog()?.textContent).toContain('新密碼已生效')
    expect(callsTo('PUT /api/auth/password')).toHaveLength(1)
    await click(byText('確定', dialog()!))
    await settle()
    expect(mainText()).toContain(`上次變更時間：${localText('2026-12-28T06:35:00.000Z')}`)
  })

  it('result unknown stays locked after leaving and reloading, until signing in again', async () => {
    await open('/account/security/password')
    routes['PUT /api/auth/password'] = 'network'
    await fill('Passw0rd!', 'Abcdef1!')
    await click(byText('送出'))
    await settle()
    expectOutcomeUnknown()
    // 不用上次變更時間判斷結果：變更密碼頁不查 GET /api/auth/me
    expect(callsTo('GET /api/auth/me')).toHaveLength(0)
    // 取消回到密碼與隱私：提示仍在，不能用舊密碼再送
    await click(byText('取消'))
    await settle()
    expect(banners()).toContain('無法確認密碼是否已變更')
    await go(app.router, '/account/security/password')
    await settle()
    expectOutcomeUnknown()
    expect(field('舊密碼 *').value).toBe('')
    // 重新整理（同一份登入憑證）：仍鎖住
    forgetPasswordChangesInPage()
    await open('/account/security/password')
    expectOutcomeUnknown()
    // 重新登入（換了一份憑證）：已用其中一組密碼確認過，可以再變更
    writeApiSession({
      token: 'tok-9-again',
      expiresAt: Date.now() + 600_000,
      user: { id: 9, name: '王小明', role: 'employee', department: 'sales' },
    })
    await open('/account/security/password')
    expect(banners()).not.toContain('無法確認密碼是否已變更')
    expect(byText('送出').hasAttribute('disabled')).toBe(false)
    expect(localStorage.getItem(OUTCOME_UNKNOWN_KEY)).toBeNull()
  })

  it('result unknown in another browser tab: this tab does not send either', async () => {
    await open('/account/security/password')
    routes['PUT /api/auth/password'] = { status: 204 }
    await fill('Passw0rd!', 'Abcdef1!')
    // 其他分頁用同一份憑證送出後結果不明（只留下 localStorage 的鎖）
    const other = JSON.stringify({ 9: tokenFingerprint('tok-9') })
    localStorage.setItem(OUTCOME_UNKNOWN_KEY, other)
    await click(byText('送出'))
    await settle()
    expect(callsTo('PUT /api/auth/password')).toHaveLength(0)
    expectOutcomeUnknown()
  })

  it('does not keep the typed passwords', async () => {
    await open('/account/security/password')
    routes['PUT /api/auth/password'] = 'network'
    await fill('Passw0rd!', 'Abcdef1!')
    await click(byText('送出'))
    await settle()
    const stored = Object.keys(localStorage)
      .map((key) => localStorage.getItem(key) ?? '')
      .join('\n')
    expect(stored).not.toContain('Passw0rd!')
    expect(stored).not.toContain('Abcdef1!')
    // 鎖只記憑證的雜湊值
    expect(localStorage.getItem(OUTCOME_UNKNOWN_KEY)).toBe(JSON.stringify({ 9: tokenFingerprint('tok-9') }))
    expect(localStorage.getItem(OUTCOME_UNKNOWN_KEY)).not.toContain('tok-9')
  })

  it('left before the request failed with a lost connection: the status page says so and the form stays locked', async () => {
    const put = deferred()
    routes['PUT /api/auth/password'] = () => put.promise
    await open('/account/security/password')
    await fill('Passw0rd!', 'Abcdef1!')
    await click(byText('送出'))
    await click(byText('取消'))
    await settle()
    expect(path()).toBe('/account/security')
    put.resolve('network')
    await settle()
    expect(banners()).toContain('無法確認密碼是否已變更')
    expect(banners()).toContain('請不要再用原本的舊密碼送出')
    await go(app.router, '/account/security/password')
    await settle()
    expectOutcomeUnknown()
    expect(callsTo('PUT /api/auth/password')).toHaveLength(1)
  })

  it('left before the backend said the old password was wrong: the status page says so until dismissed', async () => {
    const put = deferred()
    routes['PUT /api/auth/password'] = () => put.promise
    await open('/account/security/password')
    await fill('Wrong123!', 'Abcdef1!')
    await click(byText('送出'))
    await click(byText('取消'))
    await settle()
    put.resolve({ status: 400, body: { message: 'Current password is incorrect' } })
    await settle()
    expect(banners()).toContain('密碼尚未變更')
    expect(banners()).toContain('舊密碼錯誤')
    expect(banners()).toContain('連續輸錯多次，帳號會暫時鎖定')
    await click(byText('知道了'))
    expect(banners()).toBe('')
    // 看過了：再進變更密碼頁是空白、可送出的表單
    await go(app.router, '/account/security/password')
    await settle()
    expect(banners()).toBe('')
    expect(byText('送出').hasAttribute('disabled')).toBe(false)
  })

  it('left before the backend said the old password was wrong: opening the page again shows it once', async () => {
    const put = deferred()
    routes['PUT /api/auth/password'] = () => put.promise
    await open('/account/security/password')
    await fill('Wrong123!', 'Abcdef1!')
    await click(byText('送出'))
    await click(byText('取消'))
    await settle()
    put.resolve({ status: 400, body: { message: 'Current password is incorrect' } })
    await settle()
    await go(app.router, '/account/security/password')
    await settle()
    expect(banners()).toContain('舊密碼錯誤')
    expect(byText('送出').hasAttribute('disabled')).toBe(false)
    await click(byText('取消'))
    await settle()
    expect(banners()).toBe('')
  })

  it('left before the request succeeded: the status page says the new password is in effect and refreshes the time', async () => {
    const put = deferred()
    routes['PUT /api/auth/password'] = () => put.promise
    await open('/account/security/password')
    await fill('Passw0rd!', 'Abcdef1!')
    await click(byText('送出'))
    await click(byText('取消'))
    await settle()
    routes['GET /api/auth/me'] = me('2026-12-28T06:35:00.000Z')
    put.resolve({ status: 204 })
    await settle()
    expect(mainText()).toContain('密碼已變更')
    expect(mainText()).toContain('新密碼已生效，下次登入請使用新密碼。')
    expect(mainText()).toContain(`上次變更時間：${localText('2026-12-28T06:35:00.000Z')}`)
    await click(byText('知道了'))
    expect(mainText()).not.toContain('新密碼已生效')
  })
})

describe('Password status refresh order (backend)', () => {
  it('a cancelled older request that answers late does not overwrite the newer time', async () => {
    await open('/account/security')
    const slow = deferred()
    routes['GET /api/auth/me'] = () => slow.promise
    await act(async () => notifyPasswordChanged())
    routes['GET /api/auth/me'] = me('2026-12-28T06:35:00.000Z')
    await act(async () => notifyPasswordChanged())
    await settle()
    expect(mainText()).toContain(`上次變更時間：${localText('2026-12-28T06:35:00.000Z')}`)
    slow.resolve(me('2026-12-01T02:00:00.000Z') as { status: number; body?: unknown })
    await settle()
    expect(mainText()).toContain(`上次變更時間：${localText('2026-12-28T06:35:00.000Z')}`)
  })
})
