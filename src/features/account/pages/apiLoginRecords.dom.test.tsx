// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetApiSessionInPage, writeApiSession } from '../../../auth/apiSession'
import { forgetPasswordChangesInPage, notifyPasswordChanged } from '../data/passwordApi'
import { byText, go, mainText, memoryStorage, mountAccount, visible, type Mounted } from '../test/mountApp'

/*
 * 後端模式（設定了 VITE_API_BASE_URL）的登入紀錄：來自 GET /api/auth/me/login-records?limit=7（F2E05_projectData#23）。
 * fetch 換成假的後端：依「方法 路徑」回應，並記下每次請求。
 */

type Reply = { status: number; body?: unknown } | 'network'
interface Call {
  route: string
  authorization: string | undefined
}

const RECORDS = 'GET /api/auth/me/login-records?limit=7'
const WINDOWS_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

let routes: Record<string, Reply | (() => Reply | Promise<Reply>)>
let calls: Call[]
let app: Mounted

interface ApiRecord {
  id: string
  logged_in_at: string
  user_agent: string | null
  ip: string | null
  success: boolean
}
const ok = (data: unknown): Reply => ({ status: 200, body: { message: 'ok', data } })
const record = (overrides: Partial<ApiRecord> = {}): ApiRecord => ({
  id: '1',
  logged_in_at: '2026-12-31T01:12:00.000Z',
  user_agent: WINDOWS_CHROME,
  ip: '203.0.113.24',
  success: true,
  ...overrides,
})

const callsTo = (route: string) => calls.filter((call) => call.route === route)
/** 登入紀錄表格的資料列（不含標題列），每列是各欄文字 */
const rows = () =>
  visible('main [role="table"] [role="row"]')
    .slice(1)
    .map((row) => [...row.querySelectorAll('[role="cell"]')].map((cell) => cell.textContent?.trim()))
/** 等待假後端的回應與之後的畫面更新 */
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)))

/** 後端的時間（UTC）換成這台電腦的本地時間，格式同登入紀錄：2026/12/31 09:12 */
function localText(iso: string) {
  const date = new Date(iso)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function deferred() {
  let resolve!: (reply: Reply) => void
  const promise = new Promise<Reply>((done) => (resolve = done))
  return { promise, resolve }
}

async function open() {
  app = await mountAccount('/account/security', 9, { storage: memoryStorage() })
  await settle()
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  forgetApiSessionInPage()
  forgetPasswordChangesInPage()
  routes = {
    'GET /api/auth/me': ok({ id: '9', name: '王小明', job_grade: 'staff', department: 'sales', password_changed_at: null }),
    [RECORDS]: ok([record()]),
  }
  calls = []
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const route = `${init.method ?? 'GET'} ${url.replace('https://api.test', '')}`
    const headers = init.headers as Record<string, string> | undefined
    calls.push({ route, authorization: headers?.Authorization })
    const configured = routes[route]
    if (!configured) throw new Error(`測試沒有設定 ${route} 的回應`)
    const reply = typeof configured === 'function' ? await configured() : configured
    if (reply === 'network') throw new TypeError('Failed to fetch')
    return new Response(JSON.stringify(reply.body), { status: reply.status })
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

describe('Backend mode login records', () => {
  // spectra-scenario: account-security / Backend records
  it('Backend records: local time, device label, — for null fields, no demo note', async () => {
    routes[RECORDS] = ok([
      record(),
      record({ id: '2', logged_in_at: '2026-12-30T14:05:00.000Z', user_agent: null, ip: null, success: false }),
    ])
    await open()
    expect(callsTo(RECORDS)).toHaveLength(1)
    expect(callsTo(RECORDS)[0].authorization).toBe('Bearer tok-9')
    expect(rows()).toEqual([
      [localText('2026-12-31T01:12:00.000Z'), 'Windows / Chrome', '203.0.113.24', '成功'],
      [localText('2026-12-30T14:05:00.000Z'), '—', '—', '失敗'],
    ])
    expect(mainText()).toContain('顯示最近 7 筆')
    expect(mainText()).not.toContain('示範資料')
  })

  // 換行與不蓋住狀態屬於瀏覽器排版，happy-dom 不計算版面；由 andy 在 #202 以 Edge 900／1024／1440px 實測確認
  it('a full IPv6 address is shown in full with its status', async () => {
    const ipv6 = '2001:0db8:85a3:0000:0000:8a2e:0370:7334'
    routes[RECORDS] = ok([record({ ip: ipv6, success: false })])
    await open()
    expect(rows()).toEqual([[localText('2026-12-31T01:12:00.000Z'), 'Windows / Chrome', ipv6, '失敗']])
  })

  it('keeps the backend order and shows at most 7', async () => {
    const times = Array.from({ length: 8 }, (_, index) => `2026-12-${String(31 - index).padStart(2, '0')}T01:00:00.000Z`)
    // 順序照後端：故意把較舊的一筆放在第一筆，前端不重新排序
    const reply = [
      record({ id: 'old', logged_in_at: '2026-11-01T01:00:00.000Z' }),
      ...times.map((time, index) => record({ id: String(index), logged_in_at: time })),
    ]
    routes[RECORDS] = ok(reply)
    await open()
    expect(rows().map((row) => row[0])).toEqual([localText('2026-11-01T01:00:00.000Z'), ...times.slice(0, 6).map(localText)])
  })

  it('unparseable time shows —, non-object items are skipped, only success: true is 成功', async () => {
    routes[RECORDS] = ok([record({ logged_in_at: 'not a time', success: 'yes' as unknown as boolean }), 'junk', null])
    await open()
    expect(rows()).toEqual([['—', 'Windows / Chrome', '203.0.113.24', '失敗']])
  })

  // spectra-scenario: account-security / Device label
  it('Device label', async () => {
    routes[RECORDS] = ok([
      record({
        id: 'a',
        user_agent:
          'Mozilla/5.0 (iPad; CPU OS 17_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.7 Mobile/15E148 Safari/604.1',
      }),
      record({
        id: 'b',
        user_agent:
          'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
      }),
      record({ id: 'c', user_agent: `${WINDOWS_CHROME} Edg/131.0.2903.70` }),
      record({ id: 'd', user_agent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0' }),
      record({ id: 'e', user_agent: 'curl/8.5.0' }),
    ])
    await open()
    expect(rows().map((row) => row[1])).toEqual([
      'iPad / Safari',
      'Android / Samsung Internet',
      'Windows / Edge',
      'macOS / Firefox',
      'Unknown',
    ])
  })

  // spectra-scenario: account-security / No records yet
  it('No records yet', async () => {
    routes[RECORDS] = ok([])
    await open()
    expect(rows()).toEqual([])
    expect(mainText()).toContain('目前沒有登入紀錄')
  })

  // spectra-scenario: account-security / Loading and failure
  it('Loading and failure, then 重新讀取 succeeds', async () => {
    const pending = deferred()
    routes[RECORDS] = () => pending.promise
    await open()
    expect(mainText()).toContain('正在讀取登入紀錄…')
    pending.resolve('network')
    await settle()
    expect(mainText()).toContain('目前無法取得登入紀錄，請稍後再試')
    expect(rows()).toEqual([])
    routes[RECORDS] = ok([record()])
    await act(async () => byText('重新讀取').click())
    await settle()
    expect(callsTo(RECORDS)).toHaveLength(2)
    expect(rows()).toHaveLength(1)
    expect(mainText()).not.toContain('目前無法取得登入紀錄')
  })

  it.each([
    ['a server error', { status: 500, body: { message: 'boom' } }],
    ['data that is not an array', ok({ records: [] })],
  ])('%s is a failure', async (_, reply) => {
    routes[RECORDS] = reply as Reply
    await open()
    expect(mainText()).toContain('目前無法取得登入紀錄，請稍後再試')
  })

  // spectra-scenario: account-security / Password change required
  it('Password change required', async () => {
    routes[RECORDS] = { status: 403, body: { message: '請先變更密碼', code: 'PASSWORD_CHANGE_REQUIRED' } }
    await open()
    expect(mainText()).toContain('請先變更密碼後再查看登入紀錄')
    expect(mainText()).not.toContain('目前無法取得登入紀錄')
    // 頁面上只剩密碼區塊的按鈕，登入紀錄沒有「重新讀取」
    expect(() => byText('重新讀取')).toThrow()
  })

  // spectra-scenario: account-security / Refresh after changing the password
  it('Refresh after changing the password: the records load without leaving the page', async () => {
    routes[RECORDS] = { status: 403, body: { message: '請先變更密碼', code: 'PASSWORD_CHANGE_REQUIRED' } }
    await open()
    expect(mainText()).toContain('請先變更密碼後再查看登入紀錄')
    routes[RECORDS] = ok([record()])
    await act(async () => notifyPasswordChanged())
    await settle()
    expect(callsTo(RECORDS)).toHaveLength(2)
    expect(rows()).toEqual([[localText('2026-12-31T01:12:00.000Z'), 'Windows / Chrome', '203.0.113.24', '成功']])
    expect(mainText()).not.toContain('請先變更密碼後再查看登入紀錄')
  })

  // spectra-scenario: account-security / Sign-in expired
  it('Sign-in expired: a 401 leaves the records as they were without a failure notice', async () => {
    await open()
    expect(rows()).toHaveLength(1)
    routes[RECORDS] = { status: 401, body: { message: 'expired' } }
    await act(async () => notifyPasswordChanged())
    await settle()
    expect(callsTo(RECORDS)).toHaveLength(2)
    expect(mainText()).not.toContain('目前無法取得')
    expect(rows()).toEqual([[localText('2026-12-31T01:12:00.000Z'), 'Windows / Chrome', '203.0.113.24', '成功']])
  })

  it('another 403 is an ordinary failure', async () => {
    routes[RECORDS] = { status: 403, body: { message: 'forbidden', code: 'FORBIDDEN' } }
    await open()
    expect(mainText()).toContain('目前無法取得登入紀錄，請稍後再試')
  })

  // spectra-scenario: account-security / Refresh when returning to the tab
  it('Refresh when returning to the tab: keeps the earlier records when it fails, and a later success clears the notice', async () => {
    await open()
    expect(rows()).toHaveLength(1)
    await go(app.router, '/account/profile')
    await settle()
    routes[RECORDS] = 'network'
    await go(app.router, '/account/security')
    await settle()
    expect(callsTo(RECORDS)).toHaveLength(2)
    expect(rows()).toEqual([[localText('2026-12-31T01:12:00.000Z'), 'Windows / Chrome', '203.0.113.24', '成功']])
    expect(mainText()).toContain('目前無法取得最新的登入紀錄，以下可能不是最新的')
    routes[RECORDS] = ok([record({ id: '2', ip: '198.51.100.9' }), record()])
    const retry = visible<HTMLElement>('main button').filter((button) => button.textContent?.trim() === '重新讀取')
    expect(retry).toHaveLength(1)
    await act(async () => retry[0].click())
    await settle()
    expect(rows()).toHaveLength(2)
    expect(mainText()).not.toContain('以下可能不是最新的')
  })

  it('a response that arrives after a newer request does not overwrite it', async () => {
    const first = deferred()
    routes[RECORDS] = () => first.promise
    await open()
    await go(app.router, '/account/profile')
    await settle()
    routes[RECORDS] = ok([record({ ip: '198.51.100.9' })])
    await go(app.router, '/account/security')
    await settle()
    expect(rows().map((row) => row[2])).toEqual(['198.51.100.9'])
    first.resolve(ok([record({ ip: '192.0.2.1' })]))
    await settle()
    expect(rows().map((row) => row[2])).toEqual(['198.51.100.9'])
  })
})

describe('Demo mode login records', () => {
  // spectra-scenario: account-security / Demo mode unchanged
  it('Demo mode unchanged: no request, mock records with the demo note', async () => {
    vi.unstubAllEnvs()
    app = await mountAccount('/account/security', 9)
    await settle()
    expect(callsTo(RECORDS)).toHaveLength(0)
    expect(calls).toHaveLength(0)
    expect(rows()).toHaveLength(7)
    expect(mainText()).toContain('示範資料：以下為固定的範例紀錄，不會記錄實際登入。')
  })
})
