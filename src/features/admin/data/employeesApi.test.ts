// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetApiSessionInPage, writeApiSession } from '../../../auth/apiSession'
import { setRequestIdentity } from '../../../auth/authApi'
import { API_TIMEOUT_MS, ApiError } from '../../../lib/api/client'
import {
  API_FORBIDDEN_TEXT,
  API_INVALID_TEXT,
  API_LOAD_FAILED_TEXT,
  API_UNREACHABLE_TEXT,
  API_LOOKUP_FAILED_TEXT,
  API_OUTCOME_UNKNOWN_REREAD_FAILED_TEXT,
  API_OUTCOME_UNKNOWN_TEXT,
  employeesApiBackend,
  employeeToAdminUser,
  type ApiEmployee,
} from './employeesApi'
import { draftFromUser, emptyDraft } from './rules'
import type { UserDraft } from './types'
import { addUserStep, GONE_TEXT, openUsersBackend, seedStep, statusStep, updateUserStep } from './usersStore'

const employee = (overrides: Partial<ApiEmployee> = {}): ApiEmployee => ({
  id: '21',
  employee_no: 'E021',
  name: '測試員',
  job_title: '人資專員',
  department_id: '1',
  department: 'hr',
  job_grade_id: '3',
  job_grade: 'employee',
  email: 'tester@company.com',
  account_status: 'active',
  created_at: '2026-12-01T00:00:00.000Z',
  ...overrides,
})

describe('employeeToAdminUser', () => {
  // spectra-scenario: admin-user-accounts / List shows backend employees / mapping one employee
  it('maps the spec example: manager in sales, null job title, phone, locked account stays active', () => {
    const dto: ApiEmployee = {
      id: '497',
      employee_no: 'E002',
      name: '林小華',
      job_title: null,
      department_id: '3',
      department: 'sales',
      job_grade_id: '2',
      job_grade: 'manager',
      email: 'e002@example.com',
      phone: '0912-345-678',
      account_status: 'locked',
      created_at: '2026-12-16T08:03:32.905Z',
    }
    expect(employeeToAdminUser(dto)).toEqual({
      id: 497,
      uid: 'api-497',
      name: '林小華',
      role: 'manager',
      department: 'sales',
      jobTitle: '',
      email: 'e002@example.com',
      phone: '0912-345-678',
      status: 'active',
    })
  })

  it('keeps job title and email; phone is empty when null or absent', () => {
    expect(employeeToAdminUser(employee())).toMatchObject({ jobTitle: '人資專員', email: 'tester@company.com', phone: '' })
    expect(employeeToAdminUser(employee({ email: null })).email).toBe('')
    expect(employeeToAdminUser(employee({ phone: null })).phone).toBe('')
  })

  it('a phone that is not a string is a format error', () => {
    expect(() => employeeToAdminUser({ ...employee(), phone: 912 } as unknown as ApiEmployee)).toThrow(ApiError)
  })

  it('administrators have no department', () => {
    expect(employeeToAdminUser(employee({ job_grade: 'admin', department: 'it' }))).toMatchObject({ role: 'admin', department: null })
  })

  it('unknown job grade becomes employee and unknown department becomes none', () => {
    expect(employeeToAdminUser(employee({ job_grade: 'staff', department: 'legal' }))).toMatchObject({ role: 'employee', department: null })
  })

  // spectra-scenario: admin-user-accounts / Disabled employee
  it.each([
    [{ status: 'disabled' }, 'disabled'],
    [{ status: ' Disabled ' }, 'disabled'],
    [{ account_status: 'disabled' }, 'disabled'],
    [{ status: 'active', account_status: 'disabled' }, 'active'],
    [{ status: 'disabled', account_status: 'active' }, 'disabled'],
    [{ status: null, account_status: 'disabled' }, 'disabled'],
    [{ account_status: null }, 'active'],
    [{ account_status: 'locked' }, 'active'],
    [{ account_status: 'whatever' }, 'active'],
  ] as const)('status from %j is %s', (fields, expected) => {
    expect(employeeToAdminUser(employee(fields)).status).toBe(expected)
  })

  it('an id that is not a positive integer is a format error', () => {
    expect(() => employeeToAdminUser(employee({ id: 'abc' }))).toThrow(ApiError)
    expect(() => employeeToAdminUser(employee({ id: '0' }))).toThrow(ApiError)
  })

  // spectra-scenario: admin-user-accounts / Malformed response / id that is not a decimal positive integer
  it.each<[string, unknown]>([
    ['boolean', true],
    ['array', [5]],
    ['hexadecimal string', '0x10'],
    ['exponent string', '1e3'],
    ['padded string', ' 7 '],
    ['decimal fraction', '7.0'],
    ['leading zero', '07'],
    ['empty string', ''],
    ['unsafe integer string', '9007199254740993'],
    ['fraction number', 1.5],
    ['missing', undefined],
  ])('a %s id is a format error', (_name, id) => {
    expect(() => employeeToAdminUser({ ...employee(), id } as unknown as ApiEmployee)).toThrow(ApiError)
  })

  it('a decimal string id or a positive integer number id is accepted', () => {
    expect(employeeToAdminUser(employee({ id: '12' })).id).toBe(12)
    expect(employeeToAdminUser({ ...employee(), id: 12 } as unknown as ApiEmployee).id).toBe(12)
  })

  // spectra-scenario: admin-user-accounts / Malformed response / field of the wrong type
  it.each<[string, Record<string, unknown>]>([
    ['missing name', { name: undefined }],
    ['numeric email', { email: 123 }],
    ['object job title', { job_title: {} }],
    ['numeric department', { department: 3 }],
    ['numeric account status', { account_status: 1 }],
    ['numeric status', { status: 1 }],
  ])('%s is a format error', (_name, fields) => {
    expect(() => employeeToAdminUser({ ...employee(), ...fields } as unknown as ApiEmployee)).toThrow(ApiError)
  })

  it('a null that is not a person is a format error', () => {
    expect(() => employeeToAdminUser(null as unknown as ApiEmployee)).toThrow()
  })
})

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const fetchMock = vi.fn<typeof fetch>()
const list = (...employees: ApiEmployee[]) => json(200, { message: 'Employees retrieved successfully', data: employees })
const methods = () => fetchMock.mock.calls.map(([, init]) => init?.method ?? 'GET')

describe('employeesApiBackend', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    vi.stubGlobal('fetch', fetchMock)
    localStorage.clear()
    forgetApiSessionInPage()
    writeApiSession({ token: 'tok-1', expiresAt: Date.now() + 3_600_000, user: { id: 1, name: '管理員', role: 'admin', department: null } })
  })

  afterEach(() => {
    fetchMock.mockReset()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('reads GET /api/employees with the signed-in token and maps every employee', async () => {
    fetchMock.mockResolvedValue(list(employee(), employee({ id: '22', name: '第二位', email: 'second@company.com' })))
    const backend = employeesApiBackend()
    expect(backend.apiMode).toBe(true)
    expect(backend.persistent).toBe(true)
    const users = await backend.read()
    expect(users.map((user) => [user.id, user.uid, user.name])).toEqual([
      [21, 'api-21', '測試員'],
      [22, 'api-22', '第二位'],
    ])
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.test/api/employees')
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer tok-1')
    expect(init?.method).toBe('GET')
  })

  it('the seed step returns the latest backend list', async () => {
    fetchMock.mockResolvedValue(list(employee()))
    const outcome = await employeesApiBackend().transact(seedStep)
    expect(outcome).toMatchObject({ ok: true, value: null })
    expect(outcome.latest?.map((user) => user.name)).toEqual(['測試員'])
  })

  it('a step with field errors returns them, checked against the latest list', async () => {
    fetchMock.mockResolvedValue(list(employee()))
    const outcome = await employeesApiBackend().transact(addUserStep({ ...emptyDraft(), email: 'tester@company.com' }, 'admin'))
    expect(outcome).toMatchObject({ ok: false, kind: 'invalid', errors: { name: '請輸入姓名', email: '這個 Email 已有人使用' } })
    expect(methods()).toEqual(['GET'])
  })

  it('a target missing from the latest list is gone', async () => {
    fetchMock.mockResolvedValue(list(employee()))
    const outcome = await employeesApiBackend().transact(statusStep({ id: 99, uid: 'api-99' }, 'disabled', 'admin'))
    expect(outcome).toMatchObject({ ok: false, kind: 'gone', reason: GONE_TEXT })
  })

  // spectra-scenario: admin-user-accounts / No permission
  // spectra-scenario: admin-user-accounts / Malformed response
  it.each<[string, () => Promise<Response>, string]>([
    ['connection failure', () => Promise.reject(new TypeError('Failed to fetch')), API_UNREACHABLE_TEXT],
    ['403', async () => json(403, { message: 'Forbidden' }), API_FORBIDDEN_TEXT],
    ['data not an array', async () => json(200, { message: 'ok', data: { items: [] } }), API_INVALID_TEXT],
    ['an employee with a bad id', async () => list(employee(), employee({ id: 'x' })), API_INVALID_TEXT],
    [
      'an employee missing its job grade',
      async () => list({ ...employee(), job_grade: undefined } as unknown as ApiEmployee),
      API_INVALID_TEXT,
    ],
    [
      'an employee whose name is not a string',
      async () => list(employee(), employee({ id: '22', name: 7 as unknown as string })),
      API_INVALID_TEXT,
    ],
    ['two employees with the same id', async () => list(employee(), employee({ name: '同編號' })), API_INVALID_TEXT],
    ['500', async () => json(500, { message: 'boom' }), API_LOAD_FAILED_TEXT],
    ['401', async () => json(401, { message: 'Unauthorized' }), API_LOAD_FAILED_TEXT],
  ])('%s: read rejects and the seed step fails without a list', async (_name, response, reason) => {
    fetchMock.mockImplementation(response)
    const backend = employeesApiBackend()
    await expect(backend.read()).rejects.toThrow(reason)
    const outcome = await backend.transact(seedStep)
    expect(outcome).toEqual({ ok: false, kind: 'saveFailed', reason })
  })

  // spectra-scenario: admin-user-accounts / Access lost after the list was shown
  it('a 403 on read or on the save check notifies forbidden; other failures do not', async () => {
    const backend = employeesApiBackend()
    const events: string[] = []
    const unsubscribe = backend.subscribe((event) => events.push(event))
    fetchMock.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')))
    await expect(backend.read()).rejects.toThrow(API_UNREACHABLE_TEXT)
    fetchMock.mockImplementation(async () => json(500, { message: 'boom' }))
    await expect(backend.read()).rejects.toThrow(API_LOAD_FAILED_TEXT)
    expect(events).toEqual([])
    fetchMock.mockImplementation(async () => json(403, { message: 'Forbidden' }))
    await expect(backend.read()).rejects.toThrow(API_FORBIDDEN_TEXT)
    expect(events).toEqual(['forbidden'])
    const outcome = await backend.transact(statusStep({ id: 21, uid: 'api-21' }, 'disabled', 'admin'))
    expect(outcome).toEqual({ ok: false, kind: 'saveFailed', reason: API_FORBIDDEN_TEXT })
    expect(events).toEqual(['forbidden', 'forbidden'])
    unsubscribe()
    await expect(backend.read()).rejects.toThrow(API_FORBIDDEN_TEXT)
    expect(events).toHaveLength(2)
  })

  // spectra-scenario: admin-user-accounts / Malformed response
  it('a success response that is not JSON shows the format reason', async () => {
    fetchMock.mockResolvedValue(new Response('<html>maintenance</html>', { status: 200 }))
    await expect(employeesApiBackend().read()).rejects.toThrow(API_INVALID_TEXT)
  })

  it('a timeout shows the unreachable reason', async () => {
    vi.useFakeTimers()
    try {
      fetchMock.mockImplementation(
        (_url, init) =>
          new Promise((_resolve, reject) =>
            init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))),
          ),
      )
      const reading = employeesApiBackend().read()
      const settled = expect(reading).rejects.toThrow(API_UNREACHABLE_TEXT)
      await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS)
      await settled
    } finally {
      vi.useRealTimers()
    }
  })

  it('an unreadable sign-in credential is a general load failure, not unreachable', async () => {
    setRequestIdentity('checking')
    try {
      await expect(employeesApiBackend().read()).rejects.toThrow(API_LOAD_FAILED_TEXT)
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      setRequestIdentity(undefined)
    }
  })

  it('opens the backend employees list when the backend address is set, and the browser storage otherwise', async () => {
    expect((await openUsersBackend()).apiMode).toBe(true)
    vi.stubEnv('VITE_API_BASE_URL', '')
    const local = await openUsersBackend()
    expect(local.apiMode).toBeFalsy()
    await local.read()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

const departments = [
  { id: '1', name: 'hr' },
  { id: '2', name: 'finance' },
  { id: '3', name: 'sales' },
  { id: '4', name: 'marketing' },
  { id: '5', name: 'it' },
]
const jobGrades = [
  { id: '1', name: 'admin' },
  { id: '2', name: 'manager' },
  { id: '3', name: 'employee' },
]

/**
 * 假的後端：employees 是目前的名單，寫入成功時照後端的方式更新名單並回傳；
 * writes 記錄每一筆寫入的方法、路徑與 body
 */
function fakeServer(initial: ApiEmployee[]) {
  let employees = [...initial]
  const writes: { method: string; path: string; body: unknown }[] = []
  const handlers: Partial<Record<string, (body: Record<string, unknown>, id?: string) => Response | Promise<Response>>> = {}
  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input))
    const method = init?.method ?? 'GET'
    const path = url.pathname
    if (method === 'GET' && path === '/api/employees') return list(...employees)
    if (method === 'GET' && path === '/api/departments') return json(200, { message: 'ok', data: departments })
    if (method === 'GET' && path === '/api/job-grades') return json(200, { message: 'ok', data: jobGrades })
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}
    writes.push({ method, path, body })
    const id = /^\/api\/employees\/(\d+)/.exec(path)?.[1]
    const custom = handlers[`${method} ${path.replace(/\d+/, ':id')}`]
    if (custom) return custom(body, id)
    const grade = (gradeId: unknown) => jobGrades.find((item) => item.id === String(gradeId))!.name
    const dept = (deptId: unknown) => (deptId == null ? null : departments.find((item) => item.id === String(deptId))!.name)
    if (method === 'POST' && path === '/api/employees') {
      const created = employee({
        id: '30',
        employee_no: String(body.employee_no),
        name: String(body.name),
        email: String(body.email),
        job_title: (body.job_title as string | null) ?? null,
        phone: (body.phone as string | null) ?? null,
        job_grade: grade(body.job_grade_id),
        department: dept(body.department_id),
      })
      employees = [...employees, created]
      return json(201, { message: 'Employee created successfully', data: created })
    }
    if (method === 'PATCH' && id) {
      employees = employees.map((item) =>
        item.id !== id
          ? item
          : {
              ...item,
              ...('name' in body ? { name: String(body.name) } : {}),
              ...('job_title' in body ? { job_title: body.job_title as string | null } : {}),
              ...('phone' in body ? { phone: body.phone as string | null } : {}),
              ...('job_grade_id' in body ? { job_grade: grade(body.job_grade_id) } : {}),
              ...('department_id' in body ? { department: dept(body.department_id) } : {}),
            },
      )
      return json(200, { message: 'Employee updated successfully', data: employees.find((item) => item.id === id) })
    }
    if (method === 'PUT' && id && path.endsWith('/account-status')) {
      employees = employees.map((item) => (item.id === id ? { ...item, account_status: String(body.status) } : item))
      return json(200, { message: 'ok', data: { employee_id: id, status: body.status } })
    }
    return json(404, { message: 'Not found' })
  })
  return { writes, handlers, employees: () => employees }
}

const actor = { id: 1, role: 'admin' } as const
const draftOf = (item: ApiEmployee): UserDraft => draftFromUser(employeeToAdminUser(item))

describe('employeesApiBackend writes', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    vi.stubGlobal('fetch', fetchMock)
    localStorage.clear()
    forgetApiSessionInPage()
    writeApiSession({ token: 'tok-1', expiresAt: Date.now() + 3_600_000, user: { id: 1, name: '管理員', role: 'admin', department: null } })
  })

  afterEach(() => {
    fetchMock.mockReset()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  // spectra-scenario: admin-user-accounts / Add a backend employee
  it('adds a person with POST /api/employees using the backend ids, a formatted phone and null job title', async () => {
    const server = fakeServer([employee()])
    const draft: UserDraft = {
      name: '周子涵',
      email: 'zihan.chou@company.com',
      role: 'employee',
      department: 'it',
      jobTitle: '',
      phone: '0912345678',
      employeeNo: 'E2001',
    }
    const outcome = await employeesApiBackend().transact(addUserStep(draft, 'admin', { apiMode: true, password: 'Start2026!' }), {
      password: 'Start2026!',
    })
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
    expect(outcome).toMatchObject({ ok: true, value: { id: 30, uid: 'api-30', name: '周子涵', phone: '0912-345-678' } })
    expect(outcome.latest?.map((user) => user.name)).toEqual(['測試員', '周子涵'])
  })

  it('an administrator is added without a department', async () => {
    const server = fakeServer([employee()])
    const draft: UserDraft = { ...emptyDraft(), name: '新管理員', email: 'boss@company.com', role: 'admin', employeeNo: 'A9' }
    const outcome = await employeesApiBackend().transact(addUserStep(draft, 'admin', { apiMode: true, password: 'Start2026!' }), {
      password: 'Start2026!',
    })
    expect(outcome.ok).toBe(true)
    expect(server.writes[0].body).toMatchObject({ job_grade_id: 1, department_id: null, phone: null })
  })

  it('an add without the initial password is a field error and sends nothing', async () => {
    const server = fakeServer([employee()])
    const draft: UserDraft = {
      ...emptyDraft(),
      name: '周子涵',
      email: 'z@company.com',
      role: 'employee',
      department: 'it',
      employeeNo: 'E1',
    }
    const outcome = await employeesApiBackend().transact(addUserStep(draft, 'admin', { apiMode: true }))
    expect(outcome).toMatchObject({ ok: false, kind: 'invalid', errors: { password: '請輸入初始密碼' } })
    expect(server.writes).toEqual([])
  })

  // spectra-scenario: admin-user-accounts / Edit sends only changed fields
  it('an edit sends PATCH with only the changed field and does not read departments or job grades', async () => {
    const server = fakeServer([employee()])
    const original = draftOf(employee())
    const outcome = await employeesApiBackend().transact(
      updateUserStep({ id: 21, uid: 'api-21' }, { ...original, jobTitle: '資深業務專員' }, original, actor, { apiMode: true }),
    )
    expect(server.writes).toEqual([{ method: 'PATCH', path: '/api/employees/21', body: { job_title: '資深業務專員' } }])
    expect(outcome).toMatchObject({ ok: true, value: { id: 21, jobTitle: '資深業務專員' } })
    expect(outcome.latest?.[0].jobTitle).toBe('資深業務專員')
    const paths = fetchMock.mock.calls.map(([url]) => new URL(String(url)).pathname)
    expect(paths).not.toContain('/api/departments')
    expect(paths).not.toContain('/api/job-grades')
  })

  it('an edit without differences sends no request, including a phone typed as ten digits', async () => {
    const server = fakeServer([employee({ phone: '0912-345-678' })])
    const original = draftOf(employee({ phone: '0912-345-678' }))
    const backend = employeesApiBackend()
    const same = await backend.transact(updateUserStep({ id: 21, uid: 'api-21' }, { ...original }, original, actor, { apiMode: true }))
    expect(same.ok).toBe(true)
    const digits = await backend.transact(
      updateUserStep({ id: 21, uid: 'api-21' }, { ...original, phone: '0912345678' }, original, actor, { apiMode: true }),
    )
    expect(digits.ok).toBe(true)
    expect(server.writes).toEqual([])
  })

  it('clearing the job title and phone sends null; changing the department and role sends backend ids', async () => {
    const server = fakeServer([employee({ phone: '0912-345-678' })])
    const original = draftOf(employee({ phone: '0912-345-678' }))
    const backend = employeesApiBackend()
    await backend.transact(
      updateUserStep({ id: 21, uid: 'api-21' }, { ...original, jobTitle: ' ', phone: '' }, original, actor, { apiMode: true }),
    )
    const moved = draftOf(server.employees()[0])
    await backend.transact(
      updateUserStep({ id: 21, uid: 'api-21' }, { ...moved, role: 'admin', department: '' }, moved, actor, { apiMode: true }),
    )
    expect(server.writes.map((write) => write.body)).toEqual([
      { job_title: null, phone: null },
      { job_grade_id: 1, department_id: null },
    ])
  })

  it('a changed name and department are sent together', async () => {
    const server = fakeServer([employee()])
    const original = draftOf(employee())
    await employeesApiBackend().transact(
      updateUserStep({ id: 21, uid: 'api-21' }, { ...original, name: ' 測試二 ', department: 'sales' }, original, actor, { apiMode: true }),
    )
    expect(server.writes[0].body).toEqual({ name: '測試二', department_id: 3 })
  })

  // spectra-scenario: admin-user-accounts / Enable a backend employee
  it('enabling sends PUT account-status with active and the reloaded list shows the employee active', async () => {
    const server = fakeServer([employee({ account_status: 'disabled' })])
    const outcome = await employeesApiBackend().transact(statusStep({ id: 21, uid: 'api-21' }, 'active', 'admin'))
    expect(server.writes).toEqual([{ method: 'PUT', path: '/api/employees/21/account-status', body: { status: 'active' } }])
    expect(outcome).toMatchObject({ ok: true, value: null })
    expect(outcome.latest?.[0].status).toBe('active')
  })

  it('disabling sends PUT account-status with disabled', async () => {
    const server = fakeServer([employee()])
    const outcome = await employeesApiBackend().transact(statusStep({ id: 21, uid: 'api-21' }, 'disabled', 'admin'))
    expect(server.writes).toEqual([{ method: 'PUT', path: '/api/employees/21/account-status', body: { status: 'disabled' } }])
    expect(outcome.latest?.[0].status).toBe('disabled')
  })

  it('when reloading after a successful write fails, the outcome carries only the confirmed change, not a list built from the earlier read', async () => {
    const server = fakeServer([employee()])
    const original = draftOf(employee())
    server.handlers['PATCH /api/employees/:id'] = () => {
      // 寫入成功後，下一次讀名單失敗
      const next = fetchMock.getMockImplementation()!
      fetchMock.mockImplementation(async (input, init) =>
        new URL(String(input)).pathname === '/api/employees' && (init?.method ?? 'GET') === 'GET'
          ? json(500, { message: 'boom' })
          : next(input, init),
      )
      return json(200, { message: 'ok', data: employee({ job_title: '資深專員' }) })
    }
    const outcome = await employeesApiBackend().transact(
      updateUserStep({ id: 21, uid: 'api-21' }, { ...original, jobTitle: '資深專員' }, original, actor, { apiMode: true }),
    )
    expect(outcome).toMatchObject({ ok: true, value: { jobTitle: '資深專員' } })
    expect(outcome.latest).toBeUndefined()
    // 只帶這次送出的欄位：回傳的其他欄位（例如狀態）是編輯當時的值，不能蓋掉期間已套用的較新變更
    expect(outcome.change).toEqual({ kind: 'update', id: 21, uid: 'api-21', fields: { jobTitle: '資深專員' } })
  })

  it('an edit whose reload fails carries the sent fields with the backend values and leaves out the status it returned', async () => {
    const server = fakeServer([employee()])
    const original = draftOf(employee())
    server.handlers['PATCH /api/employees/:id'] = () => {
      const next = fetchMock.getMockImplementation()!
      fetchMock.mockImplementation(async (input, init) =>
        new URL(String(input)).pathname === '/api/employees' && (init?.method ?? 'GET') === 'GET'
          ? json(500, { message: 'boom' })
          : next(input, init),
      )
      return json(200, { message: 'ok', data: employee({ name: '測試二', department: 'sales', account_status: 'disabled' }) })
    }
    const outcome = await employeesApiBackend().transact(
      updateUserStep({ id: 21, uid: 'api-21' }, { ...original, name: ' 測試二 ', department: 'sales' }, original, actor, { apiMode: true }),
    )
    expect(server.writes[0].body).toEqual({ name: '測試二', department_id: 3 })
    expect(outcome.change).toEqual({ kind: 'update', id: 21, uid: 'api-21', fields: { name: '測試二', department: 'sales' } })
  })

  it('when reloading after a successful status change fails, the change carries only the target and its new status', async () => {
    const server = fakeServer([employee()])
    server.handlers['PUT /api/employees/:id/account-status'] = () => {
      const next = fetchMock.getMockImplementation()!
      fetchMock.mockImplementation(async (input, init) =>
        new URL(String(input)).pathname === '/api/employees' && (init?.method ?? 'GET') === 'GET'
          ? json(500, { message: 'boom' })
          : next(input, init),
      )
      return json(200, { message: 'ok', data: { employee_id: '21', status: 'disabled' } })
    }
    const outcome = await employeesApiBackend().transact(statusStep({ id: 21, uid: 'api-21' }, 'disabled', 'admin'))
    expect(server.writes).toHaveLength(1)
    expect(outcome).toMatchObject({ ok: true })
    expect(outcome.latest).toBeUndefined()
    expect(outcome.change).toEqual({ kind: 'status', id: 21, uid: 'api-21', status: 'disabled' })
  })

  it('departments and job grades are read once per backend', async () => {
    fakeServer([employee()])
    const backend = employeesApiBackend()
    const original = draftOf(employee())
    await backend.transact(
      updateUserStep({ id: 21, uid: 'api-21' }, { ...original, department: 'sales' }, original, actor, { apiMode: true }),
    )
    await backend.transact(
      updateUserStep({ id: 21, uid: 'api-21' }, { ...original, department: 'it' }, { ...original, department: 'sales' }, actor, {
        apiMode: true,
      }),
    )
    const lookups = fetchMock.mock.calls.filter(([url]) => /departments|job-grades/.test(String(url)))
    expect(lookups).toHaveLength(2)
  })
})

describe('employeesApiBackend write errors', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    vi.stubGlobal('fetch', fetchMock)
    localStorage.clear()
    forgetApiSessionInPage()
    writeApiSession({ token: 'tok-1', expiresAt: Date.now() + 3_600_000, user: { id: 1, name: '管理員', role: 'admin', department: null } })
  })

  afterEach(() => {
    fetchMock.mockReset()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  const newPerson: UserDraft = {
    name: '周子涵',
    email: 'zihan.chou@company.com',
    role: 'employee',
    department: 'it',
    jobTitle: '',
    phone: '',
    employeeNo: 'E2001',
  }
  const add = (draft: UserDraft = newPerson) =>
    employeesApiBackend().transact(addUserStep(draft, 'admin', { apiMode: true, password: 'Start2026!' }), { password: 'Start2026!' })
  const editTitle = () => {
    const original = draftOf(employee())
    return employeesApiBackend().transact(
      updateUserStep({ id: 21, uid: 'api-21' }, { ...original, jobTitle: '資深專員' }, original, actor, { apiMode: true }),
    )
  }

  // spectra-scenario: admin-user-accounts / Email already used
  // spectra-scenario: admin-user-accounts / No answer from the server / error mapping
  it.each<[string, Response, Record<string, string>]>([
    ['EMAIL_TAKEN', json(409, { message: 'Email taken', code: 'EMAIL_TAKEN' }), { email: '這個 Email 已有人使用' }],
    ['EMPLOYEE_NO_TAKEN', json(409, { message: 'No taken', code: 'EMPLOYEE_NO_TAKEN' }), { employeeNo: '這個員工編號已有人使用' }],
  ])('an add rejected with %s is a field error', async (_code, response, errors) => {
    const server = fakeServer([employee()])
    server.handlers['POST /api/employees'] = () => response
    const outcome = await add()
    expect(outcome).toMatchObject({ ok: false, kind: 'invalid', errors })
    expect(server.writes).toHaveLength(1)
  })

  // spectra-scenario: admin-user-accounts / No answer from the server / error mapping
  it('MANAGER_EXISTS on save names the active manager found in the reloaded list', async () => {
    const server = fakeServer([employee()])
    server.handlers['PATCH /api/employees/:id'] = () => {
      // 這段期間別人在業務部設了主管，重讀的名單才看得到
      const next = fetchMock.getMockImplementation()!
      fetchMock.mockImplementation(async (input, init) =>
        new URL(String(input)).pathname === '/api/employees' && (init?.method ?? 'GET') === 'GET'
          ? list(employee(), employee({ id: '40', name: '陳志豪', job_grade: 'manager', department: 'sales' }))
          : next(input, init),
      )
      return json(409, { message: 'exists', code: 'MANAGER_EXISTS' })
    }
    const original = draftOf(employee())
    const outcome = await employeesApiBackend().transact(
      updateUserStep({ id: 21, uid: 'api-21' }, { ...original, role: 'manager', department: 'sales' }, original, actor, { apiMode: true }),
    )
    expect(outcome).toMatchObject({ ok: false, kind: 'invalid', errors: { department: '業務部已有主管陳志豪' } })
    expect(outcome.latest?.map((user) => user.name)).toEqual(['測試員', '陳志豪'])
  })

  // spectra-scenario: admin-user-accounts / No answer from the server / error mapping
  it('MANAGER_EXISTS on enable without a manager in the reloaded list gives the general reason', async () => {
    const server = fakeServer([employee({ job_grade: 'manager', department: 'sales', account_status: 'disabled' })])
    server.handlers['PUT /api/employees/:id/account-status'] = () => json(409, { message: 'exists', code: 'MANAGER_EXISTS' })
    const outcome = await employeesApiBackend().transact(statusStep({ id: 21, uid: 'api-21' }, 'active', 'admin'))
    expect(outcome).toMatchObject({ ok: false, kind: 'blocked', reason: '業務部已有啟用中的主管，請先調整後再啟用' })
  })

  /** 這次寫入回 response，之後讀名單都失敗 */
  const failListReadsAfter = (response: Response) => () => {
    const next = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (input, init) =>
      new URL(String(input)).pathname === '/api/employees' && (init?.method ?? 'GET') === 'GET'
        ? json(500, { message: 'boom' })
        : next(input, init),
    )
    return response
  }

  it('MANAGER_EXISTS with a failed reload keeps the error, gives the general reason and carries no earlier list', async () => {
    const server = fakeServer([employee({ job_grade: 'manager', department: 'sales', account_status: 'disabled' })])
    server.handlers['PUT /api/employees/:id/account-status'] = failListReadsAfter(json(409, { message: 'exists', code: 'MANAGER_EXISTS' }))
    const outcome = await employeesApiBackend().transact(statusStep({ id: 21, uid: 'api-21' }, 'active', 'admin'))
    expect(outcome).toMatchObject({ ok: false, kind: 'blocked', reason: '業務部已有啟用中的主管，請先調整後再啟用' })
    expect(outcome.latest).toBeUndefined()
    expect(outcome.change).toBeUndefined()
  })

  it('a 404 with a failed reload keeps gone and carries no earlier list', async () => {
    const server = fakeServer([employee()])
    server.handlers['PATCH /api/employees/:id'] = failListReadsAfter(json(404, { message: 'Employee not found' }))
    const outcome = await editTitle()
    expect(outcome).toMatchObject({ ok: false, kind: 'gone', reason: GONE_TEXT })
    expect(outcome.latest).toBeUndefined()
  })

  // spectra-scenario: admin-user-accounts / No answer from the server / error mapping
  it.each<[string, Response, string, string]>([
    ['LAST_ADMIN', json(409, { message: 'last', code: 'LAST_ADMIN' }), 'blocked', '這是最後一位啟用中的管理員，不能變更角色或停用'],
    ['SELF_CHANGE', json(403, { message: 'self', code: 'SELF_CHANGE' }), 'blocked', '不能變更自己的角色與部門'],
    ['403 without a code', json(403, { message: 'Only admins' }), 'blocked', '你沒有權限變更這位人員'],
    ['404', json(404, { message: 'Employee not found' }), 'gone', GONE_TEXT],
    ['400', json(400, { message: 'Invalid' }), 'blocked', '後端不接受這次的資料，這次的變更沒有儲存'],
    ['401', json(401, { message: 'Unauthorized' }), 'blocked', '登入已失效，請重新登入'],
  ])('an edit rejected with %s', async (_name, response, kind, reason) => {
    const server = fakeServer([employee()])
    server.handlers['PATCH /api/employees/:id'] = () => response
    const outcome = await editTitle()
    expect(outcome).toMatchObject({ ok: false, kind, reason })
    expect(outcome.latest).toBeDefined()
  })

  it('a 403 on a write does not notify forbidden and keeps the list', async () => {
    const server = fakeServer([employee()])
    server.handlers['PUT /api/employees/:id/account-status'] = () => json(403, { message: 'Only admins' })
    const backend = employeesApiBackend()
    const events: string[] = []
    backend.subscribe((event) => events.push(event))
    const outcome = await backend.transact(statusStep({ id: 21, uid: 'api-21' }, 'disabled', 'admin'))
    expect(outcome).toMatchObject({ ok: false, kind: 'blocked', reason: '你沒有權限變更這位人員' })
    expect(outcome.latest).toHaveLength(1)
    expect(events).toEqual([])
  })

  // spectra-scenario: admin-user-accounts / No answer from the server
  it.each<[string, () => Promise<Response>]>([
    ['no response', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['500', async () => json(500, { message: 'boom' })],
    ['a success that is not JSON', async () => new Response('<html></html>', { status: 200 })],
  ])('%s: the edit is not resent, the list is reloaded and the outcome is unknown', async (_name, response) => {
    const server = fakeServer([employee()])
    server.handlers['PATCH /api/employees/:id'] = response
    const outcome = await editTitle()
    expect(outcome).toMatchObject({ ok: false, kind: 'saveFailed', reason: API_OUTCOME_UNKNOWN_TEXT })
    expect(server.writes).toHaveLength(1)
    // 儲存前讀一次、失敗後重讀一次
    const reads = fetchMock.mock.calls.filter(
      ([url, init]) => new URL(String(url)).pathname === '/api/employees' && (init?.method ?? 'GET') === 'GET',
    )
    expect(reads).toHaveLength(2)
    expect(outcome.latest).toBeDefined()
  })

  // spectra-scenario: admin-user-accounts / No answer and the list cannot be reloaded
  it.each<[string, () => Promise<Response>]>([
    ['no response', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['500', async () => json(500, { message: 'boom' })],
  ])('%s and the reload also fails: the outcome has no list and says the list could not be reloaded', async (_name, response) => {
    const server = fakeServer([employee()])
    server.handlers['PATCH /api/employees/:id'] = async () => {
      // 寫入之後名單也讀不到
      const next = fetchMock.getMockImplementation()!
      fetchMock.mockImplementation(async (input, init) =>
        new URL(String(input)).pathname === '/api/employees' && (init?.method ?? 'GET') === 'GET'
          ? json(500, { message: 'boom' })
          : next(input, init),
      )
      return response()
    }
    const outcome = await editTitle()
    expect(outcome).toMatchObject({ ok: false, kind: 'saveFailed', reason: API_OUTCOME_UNKNOWN_REREAD_FAILED_TEXT })
    expect(outcome.latest).toBeUndefined()
    expect(server.writes).toHaveLength(1)
  })

  it('departments that cannot be read send no write, and the next write reads them again', async () => {
    const server = fakeServer([employee()])
    const next = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (input, init) =>
      new URL(String(input)).pathname === '/api/departments' ? json(500, { message: 'boom' }) : next(input, init),
    )
    const backend = employeesApiBackend()
    const step = () => addUserStep(newPerson, 'admin', { apiMode: true, password: 'Start2026!' })
    expect(await backend.transact(step(), { password: 'Start2026!' })).toMatchObject({
      ok: false,
      kind: 'saveFailed',
      reason: API_LOOKUP_FAILED_TEXT,
    })
    expect(server.writes).toEqual([])
    fetchMock.mockImplementation(next)
    expect((await backend.transact(step(), { password: 'Start2026!' })).ok).toBe(true)
  })

  it('a department without a backend id sends no write', async () => {
    const server = fakeServer([employee()])
    const next = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (input, init) =>
      new URL(String(input)).pathname === '/api/departments'
        ? json(200, { message: 'ok', data: [{ id: '1', name: 'hr' }] })
        : next(input, init),
    )
    expect(await add()).toMatchObject({ ok: false, kind: 'saveFailed', reason: API_LOOKUP_FAILED_TEXT })
    expect(server.writes).toEqual([])
  })
})

describe('employeesApiBackend resetPassword', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    vi.stubGlobal('fetch', fetchMock)
    localStorage.clear()
    forgetApiSessionInPage()
    writeApiSession({ token: 'tok-1', expiresAt: Date.now() + 3_600_000, user: { id: 1, name: '管理員', role: 'admin', department: null } })
  })

  afterEach(() => {
    fetchMock.mockReset()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  // spectra-scenario: admin-user-accounts / Reset a password
  it('sends PUT /api/employees/:id/password with new_password and succeeds on 204', async () => {
    const server = fakeServer([employee()])
    server.handlers['PUT /api/employees/:id/password'] = () => new Response(null, { status: 204 })
    const result = await employeesApiBackend().resetPassword!({ id: 21, uid: 'api-21' }, 'NewPass2026')
    expect(result).toMatchObject({ ok: true })
    expect(server.writes).toEqual([{ method: 'PUT', path: '/api/employees/21/password', body: { new_password: 'NewPass2026' } }])
  })

  it.each<[string, () => Promise<Response>, string]>([
    ['403', async () => json(403, { message: 'Only admins' }), '你沒有權限變更這位人員'],
    ['404', async () => json(404, { message: 'Account not found' }), GONE_TEXT],
    ['400', async () => json(400, { message: 'Invalid' }), '後端不接受這次的資料，這次的變更沒有儲存'],
    ['no response', () => Promise.reject(new TypeError('Failed to fetch')), '無法確認密碼是否已重設，新密碼可能已經生效，請確認後再操作'],
    ['500', async () => json(500, { message: 'boom' }), '無法確認密碼是否已重設，新密碼可能已經生效，請確認後再操作'],
  ])('%s gives a reason and is not resent', async (_name, response, reason) => {
    const server = fakeServer([employee()])
    server.handlers['PUT /api/employees/:id/password'] = response
    const result = await employeesApiBackend().resetPassword!({ id: 21, uid: 'api-21' }, 'NewPass2026')
    expect(result).toMatchObject({ ok: false, reason })
    expect(server.writes).toHaveLength(1)
  })

  it('a person no longer in the latest list is gone without sending the reset', async () => {
    const server = fakeServer([employee({ id: '22' })])
    const result = await employeesApiBackend().resetPassword!({ id: 21, uid: 'api-21' }, 'NewPass2026')
    expect(result).toMatchObject({ ok: false, reason: GONE_TEXT })
    // 重讀到的名單一起回傳，讓列表移除這位人員
    expect(result.latest?.map((user) => user.id)).toEqual([22])
    expect(server.writes).toEqual([])
  })

  it('a list that cannot be read before the reset says to press 重設密碼 again, not 重試', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const result = await employeesApiBackend().resetPassword!({ id: 21, uid: 'api-21' }, 'NewPass2026')
    expect(result).toEqual({ ok: false, reason: '無法連線到伺服器，請稍後再按「重設密碼」。伺服器剛啟動時可能需要將近一分鐘。' })
  })

  it('the demo backends have no resetPassword', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '')
    expect((await openUsersBackend()).resetPassword).toBeUndefined()
  })
})
