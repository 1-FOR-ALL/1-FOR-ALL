import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.fn()
vi.mock('../../../auth/authApi', () => ({ authorizedRequest: (...args: unknown[]) => request(...args) }))

const { fetchProfile } = await import('./profileApi')

/*
 * 後端模式的個人資料（GET /api/auth/me）：員工編號、職稱、Email、電話。
 * 帳號資訊模組自己讀，不改共用的登入者資料。
 */

const me = (overrides: Record<string, unknown> = {}) => ({
  id: '9',
  employee_no: 'E0009',
  name: '王小明',
  job_title: '業務專員',
  email: 'ming@company.test',
  phone: '0912-345-678',
  department: 'sales',
  ...overrides,
})

beforeEach(() => {
  request.mockReset()
})

describe('fetchProfile', () => {
  it('reads the four fields from GET /api/auth/me and passes the signal', async () => {
    request.mockResolvedValue(me())
    const signal = new AbortController().signal
    await expect(fetchProfile(signal)).resolves.toEqual({
      employeeNo: 'E0009',
      jobTitle: '業務專員',
      email: 'ming@company.test',
      phone: '0912-345-678',
    })
    expect(request).toHaveBeenCalledWith('/api/auth/me', { signal })
  })

  // spectra-scenario: account-profile / Profile from the backend
  it('null job title, Email and phone become empty (the page shows —)', async () => {
    request.mockResolvedValue(me({ job_title: null, email: null, phone: null }))
    await expect(fetchProfile()).resolves.toEqual({ employeeNo: 'E0009', jobTitle: '', email: '', phone: '' })
  })

  it.each([
    ['employee_no is missing', { employee_no: undefined }],
    ['employee_no is null', { employee_no: null }],
    ['employee_no is a number', { employee_no: 9 }],
    ['job_title is a number', { job_title: 1 }],
    ['email is missing', { email: undefined }],
    ['phone is an object', { phone: {} }],
  ])('%s: 伺服器回應的格式不正確', async (_name, overrides) => {
    request.mockResolvedValue(me(overrides))
    await expect(fetchProfile()).rejects.toMatchObject({ status: 0, message: '伺服器回應的格式不正確' })
  })

  it('a response that is not an object: 伺服器回應的格式不正確', async () => {
    request.mockResolvedValue(null)
    await expect(fetchProfile()).rejects.toMatchObject({ status: 0, message: '伺服器回應的格式不正確' })
  })

  it('request errors are passed on unchanged', async () => {
    const error = new Error('offline')
    request.mockImplementation(async () => {
      throw error
    })
    await expect(fetchProfile()).rejects.toBe(error)
  })
})
