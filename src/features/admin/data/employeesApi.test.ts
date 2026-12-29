// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetApiSessionInPage, writeApiSession } from '../../../auth/apiSession'
import { setRequestIdentity, type EmployeeDto } from '../../../auth/authApi'
import { API_TIMEOUT_MS, ApiError } from '../../../lib/api/client'
import {
  API_FORBIDDEN_TEXT,
  API_INVALID_TEXT,
  API_LOAD_FAILED_TEXT,
  API_UNREACHABLE_TEXT,
  employeesApiBackend,
  employeeToAdminUser,
  READ_ONLY_TEXT,
  type ApiEmployee,
} from './employeesApi'
import { emptyDraft } from './rules'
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
  it('maps the spec example: manager in sales, null job title, locked account stays active', () => {
    const dto: EmployeeDto = {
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
      phone: '',
      status: 'active',
    })
  })

  it('keeps job title and email, and leaves phone empty', () => {
    expect(employeeToAdminUser(employee())).toMatchObject({ jobTitle: '人資專員', email: 'tester@company.com', phone: '' })
    expect(employeeToAdminUser(employee({ email: null })).email).toBe('')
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
    expect(backend.readOnly).toBe(true)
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

  // spectra-scenario: admin-user-accounts / Save blocked after validation passes / field error first
  it('a step with field errors returns them, checked against the latest list', async () => {
    fetchMock.mockResolvedValue(list(employee()))
    const outcome = await employeesApiBackend().transact(addUserStep({ ...emptyDraft(), email: 'tester@company.com' }, 'admin'))
    expect(outcome).toMatchObject({ ok: false, kind: 'invalid', errors: { name: '請輸入姓名', email: '這個 Email 已有人使用' } })
    expect(methods()).toEqual(['GET'])
  })

  // spectra-scenario: admin-user-accounts / Save blocked after validation passes
  it('a write step that passes is blocked with the read-only reason and sends only GET', async () => {
    fetchMock.mockImplementation(async () => list(employee()))
    const backend = employeesApiBackend()
    const original = {
      name: '測試員',
      email: 'tester@company.com',
      role: 'employee',
      department: 'hr',
      jobTitle: '人資專員',
      phone: '',
    } as const
    const edit = await backend.transact(
      updateUserStep({ id: 21, uid: 'api-21' }, { ...original, jobTitle: '資深專員' }, original, { id: 1, role: 'admin' }),
    )
    expect(edit).toMatchObject({ ok: false, kind: 'blocked', reason: READ_ONLY_TEXT })
    expect(edit.latest?.[0].jobTitle).toBe('人資專員')
    const add = await backend.transact(
      addUserStep({ name: '新人', email: 'new@company.com', role: 'employee', department: 'it', jobTitle: '', phone: '' }, 'admin'),
    )
    expect(add).toMatchObject({ ok: false, kind: 'blocked', reason: READ_ONLY_TEXT })
    expect(add.latest).toHaveLength(1)
    expect(methods()).toEqual(['GET', 'GET'])
  })

  // spectra-scenario: admin-user-accounts / Disable blocked
  it('disabling an active employee is blocked and the employee stays active', async () => {
    fetchMock.mockResolvedValue(list(employee()))
    const outcome = await employeesApiBackend().transact(statusStep({ id: 21, uid: 'api-21' }, 'disabled', 'admin'))
    expect(outcome).toMatchObject({ ok: false, kind: 'blocked', reason: READ_ONLY_TEXT })
    expect(outcome.latest?.[0].status).toBe('active')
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
    expect((await openUsersBackend()).readOnly).toBe(true)
    vi.stubEnv('VITE_API_BASE_URL', '')
    const local = await openUsersBackend()
    expect(local.readOnly).toBeFalsy()
    await local.read()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
