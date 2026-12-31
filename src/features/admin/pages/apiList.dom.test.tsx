// @vitest-environment happy-dom
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetApiSessionInPage, writeApiSession } from '../../../auth/apiSession'
import type { ApiEmployee } from '../data/employeesApi'
import { openUsersBackend, usersBackendSource } from '../data/usersStore'
import {
  byText,
  click,
  dialog,
  dialogButton,
  field,
  location,
  mainText,
  mountAdmin,
  pageText,
  row,
  rowNames,
  tabLabels,
  toastText,
  type,
} from '../test/mountAdmin'

/*
 * 後端模式（設定了 VITE_API_BASE_URL）：人員帳號改讀 GET /api/employees，修改在儲存時擋下，不送出寫入請求。
 * 用真正的 openUsersBackend（mountAdmin 預設換成記憶體版），fetch 換成可控制的假回應
 */

const testOpen = usersBackendSource.open
const fetchMock = vi.fn<typeof fetch>()
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

const employee = (overrides: Partial<ApiEmployee>): ApiEmployee => ({
  id: '1',
  employee_no: 'E001',
  name: '後端管理員',
  job_title: '系統管理員',
  department_id: null,
  department: null,
  job_grade_id: '1',
  job_grade: 'admin',
  email: 'admin@example.com',
  account_status: 'active',
  created_at: '2026-12-01T00:00:00.000Z',
  ...overrides,
})

const employees: ApiEmployee[] = [
  employee({}),
  employee({
    id: '497',
    employee_no: 'E002',
    name: '林小華',
    job_title: null,
    department_id: '3',
    department: 'sales',
    job_grade_id: '2',
    job_grade: 'manager',
    email: 'e002@example.com',
    account_status: 'locked',
  }),
  employee({ id: '498', name: '陳停用', job_grade: 'employee', department: 'it', email: 'e003@example.com', status: 'disabled' }),
  employee({ id: '499', name: '沒信箱', job_grade: 'employee', department: 'hr', email: null, job_title: '人資專員' }),
]

const respondWith = (response: () => Promise<Response>) => fetchMock.mockImplementation(response)
const okList = () => respondWith(async () => json(200, { message: 'ok', data: employees }))
const methods = () => fetchMock.mock.calls.map(([, init]) => init?.method ?? 'GET')
const action = (name: string, label: string) => row(name).querySelector<HTMLButtonElement>(`button[aria-label="${label}「${name}」"]`)
const contentTab = (label: string) => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent === label)!

const signIn = () =>
  writeApiSession({
    token: 'tok-1',
    expiresAt: Date.now() + 3_600_000,
    user: { id: 1, name: '後端管理員', role: 'admin', department: null },
  })
const mountApi = (path: string) => mountAdmin(path, { beforeMount: signIn })

beforeEach(() => {
  usersBackendSource.open = openUsersBackend
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  vi.stubGlobal('fetch', fetchMock)
  forgetApiSessionInPage()
})

afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

afterAll(() => {
  usersBackendSource.open = testOpen
})

describe('Backend employee list in API mode', () => {
  // spectra-scenario: admin-user-accounts / List shows backend employees
  // spectra-scenario: admin-user-accounts / List shows backend employees / mapping one employee
  it('lists the backend employees with mapped role, department, job title and email, and none of the seed people', async () => {
    okList()
    await mountApi('/admin/users')
    expect(rowNames()).toEqual(['後端管理員（你）', '林小華', '沒信箱'])
    expect(mainText()).not.toContain('張雅婷')
    expect([...row('林小華').querySelectorAll('td')].slice(1, 5).map((cell) => cell.textContent)).toEqual([
      '主管',
      '業務部',
      '—',
      'e002@example.com',
    ])
    expect(mainText()).toContain('資料來自後端；這裡的修改還不會存到後端')
    expect(mainText()).not.toContain('示範資料')
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.test/api/employees')
  })

  // spectra-scenario: admin-user-accounts / Disabled employee
  it('a disabled employee appears only under the disabled tab', async () => {
    okList()
    await mountApi('/admin/users')
    expect(rowNames()).not.toContain('陳停用')
    await click(contentTab('已停用'))
    expect(rowNames()).toEqual(['陳停用已停用'])
  })

  // spectra-scenario: admin-user-accounts / Demo mode unchanged
  it('without the backend address shows the seed people and sends no request', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '')
    await mountAdmin('/admin/users')
    expect(mainText()).toContain('共 16 人')
    expect(mainText()).toContain('示範資料：這裡的修改只在後臺生效')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('Writes blocked at save in API mode', () => {
  // spectra-scenario: admin-user-accounts / Save blocked after validation passes
  it('editing keeps the tab and draft and shows the not-yet-saved reason, with only GET requests', async () => {
    okList()
    const mounted = await mountApi('/admin/users')
    expect(byText('新增人員')).toBeTruthy()
    await click(action('沒信箱', '編輯')!)
    expect(location(mounted)).toBe('/admin/users/499')
    await type(field('Email *'), 'hr@example.com')
    await type(field('職稱'), '資深專員')
    await click(byText('儲存'))
    expect(mainText()).toContain('後端尚未開放修改，這次的變更沒有儲存')
    expect(location(mounted)).toBe('/admin/users/499')
    expect(tabLabels()).toContain('編輯：沒信箱')
    expect(field('職稱').value).toBe('資深專員')
    expect(methods().every((method) => method === 'GET')).toBe(true)
  })

  // spectra-scenario: admin-user-accounts / Save blocked after validation passes / field error first
  it('an empty name shows its field error and not the not-yet-saved reason', async () => {
    okList()
    await mountApi('/admin/users/new')
    expect(tabLabels()).toContain('新增人員')
    await type(field('Email *'), 'new@example.com')
    await click(byText('儲存'))
    expect(mainText()).toContain('請輸入姓名')
    expect(mainText()).not.toContain('後端尚未開放修改')
  })

  // spectra-scenario: admin-user-accounts / Disable blocked
  it('confirming disable shows the blocked notice and the employee stays active', async () => {
    okList()
    await mountApi('/admin/users')
    await click(action('林小華', '停用')!)
    await click(dialogButton('停用'))
    expect(toastText()).toContain('後端尚未開放修改，這次的變更沒有儲存')
    expect(rowNames()).toContain('林小華')
    expect(methods().every((method) => method === 'GET')).toBe(true)
  })

  // spectra-scenario: admin-user-accounts / Reset password without email
  it('reset password for someone without email shows no empty address and sends nothing', async () => {
    okList()
    await mountApi('/admin/users')
    const before = fetchMock.mock.calls.length
    await click(action('沒信箱', '重設密碼')!)
    expect(dialog()?.textContent).toContain('重設密碼（尚未開放）')
    expect(dialog()?.textContent).not.toMatch(/寄送重設密碼信至\s*。/)
    expect(fetchMock.mock.calls.length).toBe(before)
  })
})

describe('Backend list load failure', () => {
  // spectra-scenario: admin-user-accounts / Server unreachable then retry
  it('shows the unreachable reason with retry, then the list after retry', async () => {
    respondWith(() => Promise.reject(new TypeError('Failed to fetch')))
    await mountApi('/admin/users')
    expect(pageText()).toContain('無法連線到伺服器，請稍後按「重試」。伺服器剛啟動時可能需要將近一分鐘。')
    expect(rowNames()).toEqual([])
    okList()
    await click(byText('重試'))
    expect(rowNames()).toContain('林小華')
  })

  // spectra-scenario: admin-user-accounts / No permission
  it('a 403 says the user has no permission', async () => {
    respondWith(async () => json(403, { message: 'Forbidden' }))
    await mountApi('/admin/users')
    expect(pageText()).toContain('你沒有權限讀取人員資料。')
  })

  // spectra-scenario: admin-user-accounts / Malformed response
  it('an employee with a bad id shows the format reason and no rows', async () => {
    respondWith(async () => json(200, { message: 'ok', data: [...employees, employee({ id: 'x' })] }))
    await mountApi('/admin/users')
    expect(pageText()).toContain('伺服器回應的格式不正確，請稍後按「重試」。')
    expect(rowNames()).toEqual([])
  })

  it('a reload failure after the list was shown keeps the list and says it is not guaranteed current', async () => {
    okList()
    await mountApi('/admin/users')
    respondWith(() => Promise.reject(new TypeError('Failed to fetch')))
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    await click(document.body)
    document.dispatchEvent(new Event('visibilitychange'))
    await click(document.body)
    expect(pageText()).toContain('無法讀取最新的人員資料，下面的名單不保證是最新的')
    expect(pageText()).not.toContain('瀏覽器的資料庫')
    expect(rowNames()).toContain('林小華')
  })
})

describe('Access lost after the list was shown', () => {
  const forbidden = () => respondWith(async () => json(403, { message: 'Forbidden' }))
  const becomeVisible = async () => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    await click(document.body)
  }

  // spectra-scenario: admin-user-accounts / Access lost after the list was shown
  it('a 403 on reload removes the list and shows the no-permission reason; retry loads it again', async () => {
    okList()
    await mountApi('/admin/users')
    expect(rowNames()).toContain('林小華')
    forbidden()
    await becomeVisible()
    expect(pageText()).toContain('你沒有權限讀取人員資料。')
    expect(pageText()).not.toContain('不保證是最新的')
    expect(pageText()).not.toContain('林小華')
    expect(rowNames()).toEqual([])
    const calls = fetchMock.mock.calls.length
    await becomeVisible()
    expect(fetchMock.mock.calls.length).toBe(calls)
    okList()
    await click(byText('重試'))
    expect(rowNames()).toContain('林小華')
    expect(pageText()).not.toContain('你沒有權限讀取人員資料。')
  })

  // spectra-scenario: admin-user-accounts / Access lost after the list was shown / at the save check
  it('a 403 at the save check removes the form and shows the no-permission reason', async () => {
    okList()
    await mountApi('/admin/users/499')
    await type(field('職稱'), '資深專員')
    forbidden()
    await click(byText('儲存'))
    expect(pageText()).toContain('你沒有權限讀取人員資料。')
    expect(document.querySelector('form')).toBeNull()
    expect(pageText()).not.toContain('沒信箱')
    expect(pageText()).not.toContain('資深專員')
  })

  // spectra-scenario: admin-user-accounts / Access lost after the list was shown / earlier response arrives late
  it('an earlier reload that succeeds after the 403 does not bring the list back', async () => {
    okList()
    await mountApi('/admin/users')
    let release: (response: Response) => void = () => {}
    respondWith(() => new Promise<Response>((resolve) => (release = resolve)))
    await becomeVisible()
    forbidden()
    await becomeVisible()
    expect(pageText()).toContain('你沒有權限讀取人員資料。')
    release(json(200, { message: 'ok', data: employees }))
    await click(document.body)
    expect(pageText()).toContain('你沒有權限讀取人員資料。')
    expect(pageText()).not.toContain('林小華')
  })
  // spectra-scenario: admin-user-accounts / Access lost after the list was shown / retry is still refused and an earlier save check arrives late
  it('a save check sent before the 403 does not bring the list back after a retry that is still refused', async () => {
    okList()
    await mountApi('/admin/users/499')
    await type(field('職稱'), '資深專員')
    let release: (response: Response) => void = () => {}
    respondWith(() => new Promise<Response>((resolve) => (release = resolve)))
    await click(byText('儲存'))
    forbidden()
    await becomeVisible()
    expect(pageText()).toContain('你沒有權限讀取人員資料。')
    await click(byText('重試'))
    expect(pageText()).toContain('你沒有權限讀取人員資料。')

    release(json(200, { message: 'ok', data: employees }))
    await click(document.body)
    expect(pageText()).toContain('你沒有權限讀取人員資料。')
    expect(pageText()).not.toContain('沒信箱')
    expect(tabLabels()).toEqual(['人員帳號'])

    okList()
    await click(byText('重試'))
    expect(tabLabels()).toEqual(['人員帳號', '編輯：沒信箱'])
  })
})
