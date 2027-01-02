// @vitest-environment happy-dom
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetApiSessionInPage, writeApiSession } from '../../../auth/apiSession'
import { API_STALE_TEXT, type ApiEmployee } from '../data/employeesApi'
import { openUsersBackend, usersBackendSource } from '../data/usersStore'
import {
  byText,
  choose,
  click,
  dialog,
  dialogButton,
  field,
  flush,
  location,
  mainText,
  pageText,
  mountAdmin,
  row,
  rowNames,
  tabLabels,
  toastText,
  topTab,
  type,
} from '../test/mountAdmin'

/*
 * 後端模式（設定了 VITE_API_BASE_URL）的寫入：新增、編輯、停用、啟用、重設密碼送到後端。
 * 用真正的 openUsersBackend（mountAdmin 預設換成記憶體版），fetch 換成假的後端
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

const departments = ['hr', 'finance', 'sales', 'marketing', 'it'].map((name, index) => ({ id: String(index + 1), name }))
const jobGrades = ['admin', 'manager', 'employee'].map((name, index) => ({ id: String(index + 1), name }))

/** 假的後端：記錄每一筆寫入；handlers 可以換掉某一種寫入的回應 */
function fakeServer() {
  let employees: ApiEmployee[] = [
    employee({}),
    employee({ id: '497', name: '林小華', job_grade: 'manager', department: 'sales', job_title: null, email: 'e002@example.com' }),
    employee({ id: '498', name: '陳停用', job_grade: 'employee', department: 'it', email: 'e003@example.com', account_status: 'disabled' }),
  ]
  const writes: { method: string; path: string; body: Record<string, unknown> }[] = []
  const handlers: Record<string, () => Promise<Response> | Response> = {}
  /** 下一個符合的請求要等到放行才回應（名單讀取用發出當下的名單回應；寫入等放行後才套用） */
  const gates: Record<string, Promise<void>[]> = {}
  const hold = (key: string) => {
    let release = () => {}
    ;(gates[key] ??= []).push(new Promise<void>((resolve) => (release = resolve)))
    return release
  }
  /** 下一個符合的寫入先套用到假資料，回應等放行才送回（後端已改好，畫面還在等回應） */
  const replyGates: Record<string, Promise<void>[]> = {}
  const holdReply = (key: string) => {
    let release = () => {}
    ;(replyGates[key] ??= []).push(new Promise<void>((resolve) => (release = resolve)))
    return release
  }
  /** listPlan 有值時，每次名單讀取依序取一個（true 為失敗）；用完才看 listFails */
  const control = { listFails: false, listPlan: [] as boolean[] }
  fetchMock.mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname
    const method = init?.method ?? 'GET'
    if (method === 'GET' && path === '/api/employees') {
      const fails = control.listPlan.length ? control.listPlan.shift() : control.listFails
      const response = fails ? json(500, { message: 'boom' }) : json(200, { message: 'ok', data: employees })
      await gates['GET /api/employees']?.shift()
      return response
    }
    if (method === 'GET' && path === '/api/departments') return json(200, { message: 'ok', data: departments })
    if (method === 'GET' && path === '/api/job-grades') return json(200, { message: 'ok', data: jobGrades })
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}
    writes.push({ method, path, body })
    const key = `${method} ${path.replace(/\d+/, ':id')}`
    await gates[key]?.shift()
    const response = await respond(key, path, body)
    await replyGates[key]?.shift()
    return response
  })
  async function respond(key: string, path: string, body: Record<string, unknown>): Promise<Response> {
    if (handlers[key]) return handlers[key]()
    const id = /\/api\/employees\/(\d+)/.exec(path)?.[1]
    if (key === 'POST /api/employees') {
      const created = employee({
        id: '30',
        name: String(body.name),
        email: String(body.email),
        job_grade: jobGrades.find((item) => Number(item.id) === body.job_grade_id)!.name,
        department: departments.find((item) => Number(item.id) === body.department_id)?.name ?? null,
        job_title: (body.job_title as string | null) ?? null,
        phone: (body.phone as string | null) ?? null,
      })
      employees = [...employees, created]
      return json(201, { message: 'created', data: created })
    }
    if (key === 'PATCH /api/employees/:id') {
      employees = employees.map((item) =>
        item.id === id ? { ...item, ...('job_title' in body ? { job_title: body.job_title as string } : {}) } : item,
      )
      return json(200, { message: 'ok', data: employees.find((item) => item.id === id) })
    }
    if (key === 'PUT /api/employees/:id/account-status') {
      employees = employees.map((item) => (item.id === id ? { ...item, account_status: String(body.status) } : item))
      return json(200, { message: 'ok', data: { employee_id: id, status: body.status } })
    }
    if (key === 'PUT /api/employees/:id/password') return new Response(null, { status: 204 })
    return json(404, { message: 'Not found' })
  }
  return {
    writes,
    handlers,
    hold,
    holdReply,
    /** 假後端目前的帳號狀態 */
    statusOf: (id: string) => employees.find((item) => item.id === id)?.account_status,
    control,
    remove: (id: string) => (employees = employees.filter((item) => item.id !== id)),
    /** 另一位管理員直接在後端新增或修改人員（不經過這個畫面） */
    add: (item: ApiEmployee) => (employees = [...employees, item]),
    update: (id: string, patch: Partial<ApiEmployee>) =>
      (employees = employees.map((item) => (item.id === id ? { ...item, ...patch } : item))),
  }
}

/** 另一位啟用中的人員，給「期間其他人員被更新」的情境用 */
const WANG = employee({ id: '499', name: '王大明', job_grade: 'employee', department: 'it', job_title: null, email: 'e004@example.com' })

const signIn = () =>
  writeApiSession({
    token: 'tok-1',
    expiresAt: Date.now() + 3_600_000,
    user: { id: 1, name: '後端管理員', role: 'admin', department: null },
  })
const mountApi = (path: string) => mountAdmin(path, { beforeMount: signIn })
const becomeVisible = async () => {
  document.dispatchEvent(new Event('visibilitychange'))
  await flush()
}
const action = (name: string, label: string) => row(name).querySelector<HTMLButtonElement>(`button[aria-label="${label}「${name}」"]`)!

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

/** 填好新增表單（初始密碼另外填） */
async function fillNewPerson() {
  await type(field('姓名 *'), '周子涵')
  await type(field('Email *'), 'zihan.chou@company.com')
  await type(field('員工編號 *'), 'E2001')
  await choose('角色 *', '員工')
  await choose('部門', '資訊部')
  await type(field('電話'), '0912345678')
}

describe('Writes saved to the backend in API mode: form', () => {
  // spectra-scenario: admin-user-accounts / Add a backend employee
  it('adds a person: POST with the form values, the tab closes, the toast shows and the list has the person', async () => {
    const server = fakeServer()
    const mounted = await mountApi('/admin/users/new')
    await fillNewPerson()
    await type(field('初始密碼 *'), 'Start2026!')
    await click(byText('儲存'))
    expect(server.writes).toEqual([
      {
        method: 'POST',
        path: '/api/employees',
        body: {
          employee_no: 'E2001',
          name: '周子涵',
          email: 'zihan.chou@company.com',
          password: 'Start2026!',
          job_grade_id: 3,
          department_id: 5,
          job_title: null,
          phone: '0912-345-678',
        },
      },
    ])
    expect(location(mounted)).toBe('/admin/users')
    expect(tabLabels()).toEqual(['人員帳號'])
    expect(toastText()).toContain('已新增「周子涵」')
    expect(rowNames()).toContain('周子涵')
  })

  // spectra-scenario: admin-user-accounts / Add form field rules
  it('the add form checks the initial password and sends nothing while it is missing', async () => {
    const server = fakeServer()
    await mountApi('/admin/users/new')
    await fillNewPerson()
    await click(byText('儲存'))
    expect(mainText()).toContain('請輸入初始密碼')
    expect(server.writes).toEqual([])
  })

  // spectra-scenario: admin-user-accounts / Initial password not stored
  it('the initial password is never written to sessionStorage and is empty after switching tabs', async () => {
    fakeServer()
    await mountApi('/admin/users/new')
    await type(field('姓名 *'), '周子涵')
    await type(field('初始密碼 *'), 'Secret-2026')
    expect(mainText()).toContain('對方第一次登入時必須改密碼；切換頁籤或重新整理後需要重新輸入')
    await click(topTab('人員帳號'))
    const stored = Object.keys(sessionStorage).map((key) => sessionStorage.getItem(key) ?? '')
    expect(stored.some((value) => value.includes('周子涵'))).toBe(true)
    expect(stored.some((value) => value.includes('Secret-2026'))).toBe(false)
    expect(Object.keys(localStorage).some((key) => (localStorage.getItem(key) ?? '').includes('Secret-2026'))).toBe(false)
    await click(topTab('新增人員'))
    expect(field('姓名 *').value).toBe('周子涵')
    expect(field('初始密碼 *').value).toBe('')
  })

  // spectra-scenario: admin-user-accounts / Email read-only on edit
  it('the edit form shows Email read-only; editing sends PATCH with only the job title', async () => {
    const server = fakeServer()
    await mountApi('/admin/users/497')
    expect(field('Email *').readOnly).toBe(true)
    expect(mainText()).toContain('Email 是登入帳號，建立後不能修改')
    expect(() => field('員工編號 *')).toThrow()
    expect(() => field('初始密碼 *')).toThrow()
    await type(field('職稱'), '資深業務專員')
    await click(byText('儲存'))
    // spectra-scenario: admin-user-accounts / Edit sends only changed fields
    expect(server.writes).toEqual([{ method: 'PATCH', path: '/api/employees/497', body: { job_title: '資深業務專員' } }])
    expect(toastText()).toContain('已儲存「林小華」的資料')
  })

  it('demo mode keeps the old form: no 員工編號 or 初始密碼 and Email can be edited', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '')
    await mountAdmin('/admin/users/new')
    expect(() => field('員工編號 *')).toThrow()
    expect(() => field('初始密碼 *')).toThrow()
    await mountAdmin('/admin/users/2')
    expect(field('Email *').readOnly).toBe(false)
  })
})

const contentTab = (label: string) => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent === label)!

describe('Disable, enable and reset password in API mode', () => {
  // spectra-scenario: admin-user-accounts / Disable dialog text in API mode
  it('the disable dialog says the person can no longer sign in; confirming sends PUT and moves the person', async () => {
    const server = fakeServer()
    await mountApi('/admin/users')
    await click(action('林小華', '停用'))
    expect(dialog()?.textContent).toContain('停用後，林小華 將無法登入，在後臺會列為「已停用」。')
    expect(dialog()?.textContent).not.toContain('示範狀態')
    await click(dialogButton('停用'))
    expect(server.writes).toEqual([{ method: 'PUT', path: '/api/employees/497/account-status', body: { status: 'disabled' } }])
    expect(toastText()).toContain('已停用「林小華」')
    expect(rowNames()).not.toContain('林小華')
  })

  // spectra-scenario: admin-user-accounts / Background reload during a write
  it('a background reload that returns the old list during the disable does not keep the person in the active list', async () => {
    const server = fakeServer()
    await mountApi('/admin/users')
    const releasePut = server.hold('PUT /api/employees/:id/account-status')
    await click(action('林小華', '停用'))
    await click(dialogButton('停用'))
    // 停用還沒套用時回到這個分頁：背景重讀先帶著「啟用中」的名單回來
    await becomeVisible()
    expect(rowNames()).toContain('林小華')
    releasePut()
    await flush()
    expect(toastText()).toContain('已停用「林小華」')
    expect(rowNames()).not.toContain('林小華')
    await click(contentTab('已停用'))
    expect(rowNames()).toContain('林小華已停用')
    expect(server.writes.filter((write) => write.method === 'PUT')).toHaveLength(1)
  })

  // spectra-scenario: admin-user-accounts / Background reload during a write
  it('an old background reload that arrives after the disable does not bring the person back', async () => {
    const server = fakeServer()
    await mountApi('/admin/users')
    const releasePut = server.hold('PUT /api/employees/:id/account-status')
    await click(action('林小華', '停用'))
    await click(dialogButton('停用'))
    // 停用期間的背景重讀拿到「啟用中」的名單，但最後才回來
    const releaseRead = server.hold('GET /api/employees')
    await becomeVisible()
    releasePut()
    await flush()
    expect(rowNames()).not.toContain('林小華')
    releaseRead()
    await flush()
    expect(rowNames()).not.toContain('林小華')
    expect(toastText()).toContain('已停用「林小華」')
  })

  // spectra-scenario: admin-user-accounts / Reload fails after a successful write
  it('a successful disable whose reload fails keeps the other person updated by a background reload', async () => {
    const server = fakeServer()
    server.add(WANG)
    await mountApi('/admin/users')
    const releasePut = server.hold('PUT /api/employees/:id/account-status')
    await click(action('林小華', '停用'))
    await click(dialogButton('停用'))
    // 等待期間另一位管理員停用王大明，背景重讀已顯示
    server.update('499', { account_status: 'disabled' })
    await becomeVisible()
    expect(rowNames()).toContain('林小華')
    expect(rowNames()).not.toContain('王大明')
    // 停用成功，但之後的名單讀取失敗
    server.control.listFails = true
    releasePut()
    await flush()
    expect(toastText()).toContain('已停用「林小華」')
    expect(rowNames()).not.toContain('林小華')
    expect(rowNames()).not.toContain('王大明')
    expect(pageText()).toContain(API_STALE_TEXT)
    await click(contentTab('已停用'))
    expect(rowNames()).toEqual(expect.arrayContaining(['林小華已停用', '王大明已停用']))
    expect(server.writes.filter((write) => write.method === 'PUT')).toHaveLength(1)

    server.control.listFails = false
    const before = fetchMock.mock.calls.length
    await click(byText('重試'))
    expect(fetchMock.mock.calls.slice(before).map(([, init]) => init?.method ?? 'GET')).toEqual(['GET'])
    expect(pageText()).not.toContain(API_STALE_TEXT)
    expect(rowNames()).toEqual(expect.arrayContaining(['林小華已停用', '王大明已停用']))
  })

  // spectra-scenario: admin-user-accounts / Reload fails after a successful write
  it('an old background reload that arrives after a successful write with a failed reload does not undo the write', async () => {
    const server = fakeServer()
    await mountApi('/admin/users')
    const releasePut = server.hold('PUT /api/employees/:id/account-status')
    await click(action('林小華', '停用'))
    await click(dialogButton('停用'))
    // 停用期間送出的背景重讀拿到「啟用中」的名單，但在停用成功、重讀失敗之後才回來
    const releaseRead = server.hold('GET /api/employees')
    await becomeVisible()
    server.control.listFails = true
    releasePut()
    await flush()
    expect(rowNames()).not.toContain('林小華')
    releaseRead()
    await flush()
    expect(rowNames()).not.toContain('林小華')
    expect(pageText()).toContain(API_STALE_TEXT)
  })

  // spectra-scenario: admin-user-accounts / Overlapping writes and a failed reload
  it('overlapping writes to two people keep both changes when the later reload fails', async () => {
    const server = fakeServer()
    server.add(WANG)
    const mounted = await mountApi('/admin/users/497')
    // 林小華的編輯先送出、還在等
    const releasePatch = server.hold('PATCH /api/employees/:id')
    await type(field('職稱'), '資深業務專員')
    await click(byText('儲存'))
    // 這段期間停用王大明：寫入與重讀都成功
    await click(topTab('人員帳號'))
    expect(location(mounted)).toBe('/admin/users')
    await click(action('王大明', '停用'))
    await click(dialogButton('停用'))
    expect(toastText()).toContain('已停用「王大明」')
    expect(rowNames()).not.toContain('王大明')
    // 編輯成功，但之後的名單讀取失敗
    server.control.listFails = true
    releasePatch()
    await flush()
    expect(row('林小華').textContent).toContain('資深業務專員')
    expect(rowNames()).not.toContain('王大明')
    expect(pageText()).toContain(API_STALE_TEXT)
    await click(contentTab('已停用'))
    expect(rowNames()).toContain('王大明已停用')
    expect(server.writes.map((write) => write.method)).toEqual(['PATCH', 'PUT'])
  })

  // spectra-scenario: admin-user-accounts / An earlier edit of the same person is applied after a later disable
  it('an earlier edit whose reload fails after a later disable of the same person keeps both the new job title and the disable', async () => {
    const server = fakeServer()
    const mounted = await mountApi('/admin/users/497')
    const releasePatch = server.hold('PATCH /api/employees/:id')
    await type(field('職稱'), '資深業務專員')
    await click(byText('儲存'))
    // PATCH 成功（回傳當時的「啟用中」），緊接著的名單讀取先扣住，最後失敗
    const releaseRead = server.hold('GET /api/employees')
    server.control.listPlan = [true, false, true]
    releasePatch()
    await flush()
    // 這段期間停用同一位：停用前讀取成功、PUT 成功、停用後讀取失敗
    await click(topTab('人員帳號'))
    expect(location(mounted)).toBe('/admin/users')
    await click(action('林小華', '停用'))
    await click(dialogButton('停用'))
    expect(toastText()).toContain('已停用「林小華」')
    expect(rowNames()).not.toContain('林小華')
    // 編輯那次的名單讀取最後也失敗：只補上新職稱，不把狀態改回啟用中
    releaseRead()
    await flush()
    expect(server.control.listPlan).toEqual([])
    expect(rowNames()).not.toContain('林小華')
    expect(pageText()).toContain(API_STALE_TEXT)
    await click(contentTab('已停用'))
    expect(rowNames()).toContain('林小華已停用')
    expect(row('林小華').textContent).toContain('資深業務專員')

    const before = fetchMock.mock.calls.length
    await click(byText('重試'))
    expect(fetchMock.mock.calls.slice(before).map(([, init]) => init?.method ?? 'GET')).toEqual(['GET'])
    expect(pageText()).not.toContain(API_STALE_TEXT)
    expect(rowNames()).toContain('林小華已停用')
    expect(row('林小華').textContent).toContain('資深業務專員')
    expect(server.writes.map((write) => write.method)).toEqual(['PATCH', 'PUT'])
  })

  // spectra-scenario: admin-user-accounts / Enable a backend employee
  it('enabling a disabled person sends PUT active and shows the toast', async () => {
    const server = fakeServer()
    await mountApi('/admin/users')
    await click(contentTab('已停用'))
    await click(action('陳停用', '啟用'))
    expect(server.writes).toEqual([{ method: 'PUT', path: '/api/employees/498/account-status', body: { status: 'active' } }])
    expect(toastText()).toContain('已啟用「陳停用」')
  })

  // spectra-scenario: admin-user-accounts / One status change per person at a time
  it('while enabling a person is still pending, the same person cannot be disabled, so the late enable cannot flip the list back', async () => {
    const server = fakeServer()
    const mounted = await mountApi('/admin/users')
    await click(contentTab('已停用'))
    // 啟用 PUT 已在後端生效，回應先扣住
    const releaseEnable = server.holdReply('PUT /api/employees/:id/account-status')
    await click(action('陳停用', '啟用'))
    expect(server.statusOf('498')).toBe('active')
    // 回到分頁時背景讀取已顯示陳停用啟用中，但停用按鈕暫停
    await becomeVisible()
    await click(contentTab('啟用中'))
    expect(rowNames()).toContain('陳停用')
    expect(action('陳停用', '停用').disabled).toBe(true)
    // 切到編輯頁再回列表仍暫停
    await click(action('林小華', '編輯'))
    expect(location(mounted)).toBe('/admin/users/497')
    await click(topTab('人員帳號'))
    expect(location(mounted)).toBe('/admin/users')
    expect(action('陳停用', '停用').disabled).toBe(true)
    // 其他人員照常可以操作
    expect(action('林小華', '停用').disabled).toBe(false)
    await click(action('林小華', '停用'))
    await click(dialogButton('停用'))
    expect(toastText()).toContain('已停用「林小華」')
    expect(server.writes.filter((write) => write.path.includes('/498/')).map((write) => write.body.status)).toEqual(['active'])

    // 啟用回應最後才回來，接著的名單讀取失敗：解除暫停並提示名單可能過期
    server.control.listPlan = [true]
    releaseEnable()
    await flush()
    expect(server.control.listPlan).toEqual([])
    expect(toastText()).toContain('已啟用「陳停用」')
    expect(pageText()).toContain(API_STALE_TEXT)
    expect(action('陳停用', '停用').disabled).toBe(false)

    // 再停用陳停用，PUT 與讀取都成功：畫面與後端一致
    await click(action('陳停用', '停用'))
    await click(dialogButton('停用'))
    expect(toastText()).toContain('已停用「陳停用」')
    expect(rowNames()).not.toContain('陳停用')
    await click(contentTab('已停用'))
    expect(rowNames()).toContain('陳停用已停用')
    expect(server.statusOf('498')).toBe('disabled')
    expect(server.writes.filter((write) => write.path.includes('/498/')).map((write) => write.body.status)).toEqual(['active', 'disabled'])
  })

  // spectra-scenario: admin-user-accounts / Disable dialogs of different people stay independent
  it('a pending disable of one person does not lock or close the disable dialog of another person (the first finishes first)', async () => {
    const server = fakeServer()
    server.add(WANG)
    await mountApi('/admin/users')
    const releaseLin = server.holdReply('PUT /api/employees/:id/account-status')
    await click(action('林小華', '停用'))
    await click(dialogButton('停用'))
    expect(dialogButton('停用').disabled).toBe(true)
    // 等不到回應先關掉視窗，改處理王大明：王大明的停用鍵可以按
    await click(dialogButton('取消'))
    expect(dialog()).toBeNull()
    await click(action('王大明', '停用'))
    expect(dialog()?.textContent).toContain('王大明')
    expect(dialogButton('停用').disabled).toBe(false)
    // 林小華的回應到達：王大明的視窗仍開著、可以按
    releaseLin()
    await flush()
    expect(toastText()).toContain('已停用「林小華」')
    expect(dialog()?.textContent).toContain('王大明')
    expect(dialogButton('停用').disabled).toBe(false)
    expect(server.writes.filter((write) => write.method === 'PUT').map((write) => write.path)).toEqual([
      '/api/employees/497/account-status',
    ])
    await click(dialogButton('停用'))
    expect(toastText()).toContain('已停用「王大明」')
    expect(dialog()).toBeNull()
    expect(server.statusOf('497')).toBe('disabled')
    expect(server.statusOf('499')).toBe('disabled')
    expect(server.writes.filter((write) => write.method === 'PUT').map((write) => write.path)).toEqual([
      '/api/employees/497/account-status',
      '/api/employees/499/account-status',
    ])
  })

  // spectra-scenario: admin-user-accounts / Disable dialogs of different people stay independent
  it('another person can be disabled while the first disable is still pending (the second finishes first)', async () => {
    const server = fakeServer()
    server.add(WANG)
    await mountApi('/admin/users')
    const releaseLin = server.holdReply('PUT /api/employees/:id/account-status')
    await click(action('林小華', '停用'))
    await click(dialogButton('停用'))
    await click(dialogButton('取消'))
    await click(action('王大明', '停用'))
    await click(dialogButton('停用'))
    // 放行林小華之前，王大明已停用成功
    expect(toastText()).toContain('已停用「王大明」')
    expect(dialog()).toBeNull()
    expect(rowNames()).not.toContain('王大明')
    releaseLin()
    await flush()
    expect(toastText()).toContain('已停用「林小華」')
    expect(rowNames()).not.toContain('林小華')
    await click(contentTab('已停用'))
    expect(rowNames()).toEqual(expect.arrayContaining(['林小華已停用', '王大明已停用']))
    expect(server.statusOf('497')).toBe('disabled')
    expect(server.statusOf('499')).toBe('disabled')
    expect(server.writes.filter((write) => write.method === 'PUT')).toHaveLength(2)
  })

  // spectra-scenario: admin-user-accounts / Disable dialogs of different people stay independent
  it('a rejected disable of one person does not close the disable dialog opened for another person', async () => {
    const server = fakeServer()
    server.add(WANG)
    let calls = 0
    server.handlers['PUT /api/employees/:id/account-status'] = () => {
      calls += 1
      if (calls === 1) return json(409, { message: 'last', code: 'LAST_ADMIN' })
      server.update('499', { account_status: 'disabled' })
      return json(200, { message: 'ok', data: { employee_id: '499', status: 'disabled' } })
    }
    await mountApi('/admin/users')
    const releaseLin = server.holdReply('PUT /api/employees/:id/account-status')
    await click(action('林小華', '停用'))
    await click(dialogButton('停用'))
    await click(dialogButton('取消'))
    await click(action('王大明', '停用'))
    releaseLin()
    await flush()
    expect(toastText()).toContain('這是最後一位啟用中的管理員，不能變更角色或停用')
    expect(dialog()?.textContent).toContain('王大明')
    expect(dialogButton('停用').disabled).toBe(false)
    await click(dialogButton('停用'))
    expect(toastText()).toContain('已停用「王大明」')
    expect(rowNames()).toContain('林小華')
    expect(rowNames()).not.toContain('王大明')
    expect(server.writes.filter((write) => write.method === 'PUT')).toHaveLength(2)
  })

  // spectra-scenario: admin-user-accounts / Own password in API mode
  it('the own row offers 變更密碼 that opens the account password page instead of resetting through the admin API', async () => {
    const server = fakeServer()
    const mounted = await mountApi('/admin/users')
    expect(action('後端管理員', '重設密碼')).toBeNull()
    expect(action('林小華', '重設密碼')).not.toBeNull()
    await click(action('後端管理員', '變更密碼'))
    expect(location(mounted)).toBe('/account/security/password')
    expect(server.writes).toEqual([])
  })

  // spectra-scenario: admin-user-accounts / Employee without a login account
  it('an employee without a login account can still be edited but has no disable or reset password action', async () => {
    const server = fakeServer()
    server.add(employee({ id: '500', name: '張未開', job_grade: 'employee', department: 'it', email: null, account_status: null }))
    const mounted = await mountApi('/admin/users')
    expect(row('張未開').textContent).toContain('尚未建立登入帳號')
    expect(action('張未開', '停用')).toBeNull()
    expect(action('張未開', '重設密碼')).toBeNull()
    await click(action('張未開', '編輯'))
    expect(location(mounted)).toBe('/admin/users/500')
    expect(mainText()).toContain('這位員工尚未建立登入帳號，其他欄位仍可修改')
    await type(field('職稱'), '工程師')
    await click(byText('儲存'))
    expect(server.writes).toEqual([{ method: 'PATCH', path: '/api/employees/500', body: { job_title: '工程師' } }])
    expect(toastText()).toContain('已儲存「張未開」的資料')
  })

  // spectra-scenario: admin-user-accounts / Reset a password
  it('resets a password: PUT with the new password, the dialog closes and the toast shows', async () => {
    const server = fakeServer()
    await mountApi('/admin/users')
    await click(action('林小華', '重設密碼'))
    expect(dialog()?.textContent).toContain('設定新密碼後，林小華 下次登入時必須改密碼。')
    await type(field('新密碼'), 'NewPass2026')
    await type(field('確認新密碼'), 'NewPass2026')
    await click(dialogButton('重設密碼'))
    expect(server.writes).toEqual([{ method: 'PUT', path: '/api/employees/497/password', body: { new_password: 'NewPass2026' } }])
    expect(dialog()).toBeNull()
    expect(toastText()).toContain('已重設「林小華」的密碼')
    expect(Object.keys(sessionStorage).some((key) => (sessionStorage.getItem(key) ?? '').includes('NewPass2026'))).toBe(false)
  })

  // spectra-scenario: admin-user-accounts / Passwords differ
  it.each<[string, string, string, string]>([
    ['differ', 'NewPass2026', 'NewPass2027', '兩次輸入的密碼不一致'],
    ['empty', '', '', '請輸入新密碼'],
    ['too short', 'abc1234', 'abc1234', '密碼至少 8 字'],
    ['too long', 'a'.repeat(129), 'a'.repeat(129), '密碼最多 128 字'],
  ])('passwords that %s show an error and send nothing', async (_name, first, second, message) => {
    const server = fakeServer()
    await mountApi('/admin/users')
    await click(action('林小華', '重設密碼'))
    await type(field('新密碼'), first)
    await type(field('確認新密碼'), second)
    await click(dialogButton('重設密碼'))
    expect(dialog()?.textContent).toContain(message)
    expect(server.writes).toEqual([])
  })

  it('a rejected reset keeps the dialog open with the reason', async () => {
    const server = fakeServer()
    server.handlers['PUT /api/employees/:id/password'] = () => json(403, { message: 'Only admins' })
    await mountApi('/admin/users')
    await click(action('林小華', '重設密碼'))
    await type(field('新密碼'), 'NewPass2026')
    await type(field('確認新密碼'), 'NewPass2026')
    await click(dialogButton('重設密碼'))
    expect(dialog()?.textContent).toContain('你沒有權限變更這位人員')
    expect(toastText() ?? '').not.toContain('已重設')
  })

  it('a person deleted while the reset dialog is open disappears from the list', async () => {
    const server = fakeServer()
    await mountApi('/admin/users')
    await click(action('林小華', '重設密碼'))
    server.remove('497')
    await type(field('新密碼'), 'NewPass2026')
    await type(field('確認新密碼'), 'NewPass2026')
    await click(dialogButton('重設密碼'))
    expect(dialog()?.textContent).toContain('這位人員已不存在')
    expect(rowNames()).not.toContain('林小華')
    expect(server.writes).toEqual([])
  })

  it('while the reset is waiting both buttons are disabled', async () => {
    const server = fakeServer()
    let release: (response: Response) => void = () => {}
    server.handlers['PUT /api/employees/:id/password'] = () => new Promise<Response>((resolve) => (release = resolve))
    await mountApi('/admin/users')
    await click(action('林小華', '重設密碼'))
    await type(field('新密碼'), 'NewPass2026')
    await type(field('確認新密碼'), 'NewPass2026')
    await click(dialogButton('重設密碼'))
    expect(dialogButton('重設密碼').disabled).toBe(true)
    expect(dialogButton('取消').disabled).toBe(true)
    release(new Response(null, { status: 204 }))
    await click(document.body)
    expect(dialog()).toBeNull()
  })
})

describe('Backend write errors in API mode', () => {
  // spectra-scenario: admin-user-accounts / Email already used
  it('an add rejected with EMAIL_TAKEN shows the Email error and keeps the tab and draft', async () => {
    const server = fakeServer()
    server.handlers['POST /api/employees'] = () => json(409, { message: 'taken', code: 'EMAIL_TAKEN' })
    const mounted = await mountApi('/admin/users/new')
    await fillNewPerson()
    await type(field('初始密碼 *'), 'Start2026!')
    await click(byText('儲存'))
    expect(server.writes).toHaveLength(1)
    expect(mainText()).toContain('這個 Email 已有人使用')
    expect(location(mounted)).toBe('/admin/users/new')
    expect(tabLabels()).toContain('新增人員')
    expect(field('姓名 *').value).toBe('周子涵')
  })

  // spectra-scenario: admin-user-accounts / No answer from the server
  it('an edit without an answer is not resent, the list is reloaded and the reason is shown above the save button', async () => {
    const server = fakeServer()
    server.handlers['PATCH /api/employees/:id'] = () => Promise.reject(new TypeError('Failed to fetch'))
    const mounted = await mountApi('/admin/users/497')
    await type(field('職稱'), '資深業務專員')
    const before = fetchMock.mock.calls.length
    await click(byText('儲存'))
    expect(server.writes).toHaveLength(1)
    // 儲存前讀一次名單、寫入一次、失敗後重讀一次
    expect(fetchMock.mock.calls.length - before).toBe(3)
    const alert = document.querySelector('main [role="alert"]')
    expect(alert?.textContent).toBe('無法確認這次的變更是否已儲存，名單已重新讀取，請確認後再操作')
    // 原因在「儲存」按鈕上方（DOM 順序在前）
    expect(alert!.compareDocumentPosition(byText('儲存')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(location(mounted)).toBe('/admin/users/497')
    expect(field('職稱').value).toBe('資深業務專員')
  })

  // spectra-scenario: admin-user-accounts / No answer and the list cannot be reloaded
  it('an edit without an answer whose reload also fails keeps the draft, marks the list stale and the retry only reads', async () => {
    const server = fakeServer()
    server.handlers['PATCH /api/employees/:id'] = () => {
      // 寫入之後名單也讀不到
      server.control.listFails = true
      return Promise.reject(new TypeError('Failed to fetch'))
    }
    const mounted = await mountApi('/admin/users/497')
    await type(field('職稱'), '資深業務專員')
    await click(byText('儲存'))
    // 表單上的原因（名單上方另有「名單可能不是最新的」提示）
    const alerts = [...document.querySelectorAll('main [role="alert"]')].map((item) => item.textContent)
    expect(alerts).toContain('無法確認這次的變更是否已儲存，也無法重新讀取名單。請先重試讀取名單，再確認結果。')
    expect(pageText()).toContain(API_STALE_TEXT)
    expect(location(mounted)).toBe('/admin/users/497')
    expect(field('職稱').value).toBe('資深業務專員')

    server.control.listFails = false
    const before = fetchMock.mock.calls.length
    await click(byText('重試'))
    expect(fetchMock.mock.calls.slice(before).map(([, init]) => init?.method ?? 'GET')).toEqual(['GET'])
    expect(pageText()).not.toContain(API_STALE_TEXT)
    expect(server.writes).toHaveLength(1)
  })

  // spectra-scenario: admin-user-accounts / Rejected write and the list cannot be reloaded
  it('a disable answered with 404 whose reload fails keeps the other person updated by a background reload', async () => {
    const server = fakeServer()
    server.add(WANG)
    await mountApi('/admin/users')
    const releasePut = server.hold('PUT /api/employees/:id/account-status')
    server.handlers['PUT /api/employees/:id/account-status'] = () => {
      server.control.listFails = true
      return json(404, { message: 'Employee not found' })
    }
    await click(action('林小華', '停用'))
    await click(dialogButton('停用'))
    server.update('499', { account_status: 'disabled' })
    await becomeVisible()
    expect(rowNames()).not.toContain('王大明')
    releasePut()
    await flush()
    expect(toastText()).toContain('這位人員已不存在，或人員資料已被其他分頁重設，這次的變更沒有儲存')
    expect(rowNames()).not.toContain('王大明')
    expect(rowNames()).toContain('林小華')
    expect(pageText()).toContain(API_STALE_TEXT)
    expect(server.writes.filter((write) => write.method === 'PUT')).toHaveLength(1)
  })

  it('a rejected disable shows the reason in the 無法完成 notice and keeps the list', async () => {
    const server = fakeServer()
    server.handlers['PUT /api/employees/:id/account-status'] = () => json(409, { message: 'last', code: 'LAST_ADMIN' })
    await mountApi('/admin/users')
    await click(action('林小華', '停用'))
    await click(dialogButton('停用'))
    expect(toastText()).toContain('這是最後一位啟用中的管理員，不能變更角色或停用')
    expect(rowNames()).toContain('林小華')
  })
})
