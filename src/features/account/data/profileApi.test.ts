import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.fn()
vi.mock('../../../auth/authApi', () => ({ authorizedRequest: (...args: unknown[]) => request(...args) }))

const { fetchProfile, updatePhone, uploadAvatar, removeAvatar } = await import('./profileApi')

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
  avatar_url: 'https://files.test/a.jpg',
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
      avatarUrl: 'https://files.test/a.jpg',
    })
    expect(request).toHaveBeenCalledWith('/api/auth/me', { signal })
  })

  // spectra-scenario: account-profile / Profile from the backend
  it('null job title, Email and phone become empty (the page shows —), a null avatar_url stays null', async () => {
    request.mockResolvedValue(me({ job_title: null, email: null, phone: null, avatar_url: null }))
    await expect(fetchProfile()).resolves.toEqual({ employeeNo: 'E0009', jobTitle: '', email: '', phone: '', avatarUrl: null })
  })

  it.each([
    ['employee_no is missing', { employee_no: undefined }],
    ['employee_no is null', { employee_no: null }],
    ['employee_no is a number', { employee_no: 9 }],
    ['job_title is a number', { job_title: 1 }],
    ['email is missing', { email: undefined }],
    ['phone is an object', { phone: {} }],
    ['avatar_url is missing', { avatar_url: undefined }],
    ['avatar_url is a number', { avatar_url: 1 }],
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

const jpegDataUrl = 'data:image/jpeg;base64,' + btoa('\xff\xd8\xff\xe0jpeg')

describe('updatePhone', () => {
  // spectra-scenario: account-profile / Save phone and avatar
  it('sends PATCH /api/auth/me with { phone } and reads the response like GET /api/auth/me', async () => {
    request.mockResolvedValue(me({ phone: '0987-654-321' }))
    await expect(updatePhone('0987-654-321')).resolves.toMatchObject({ employeeNo: 'E0009', phone: '0987-654-321' })
    expect(request).toHaveBeenCalledWith('/api/auth/me', { method: 'PATCH', body: { phone: '0987-654-321' } })
  })

  it('null clears the phone', async () => {
    request.mockResolvedValue(me({ phone: null }))
    await expect(updatePhone(null)).resolves.toMatchObject({ phone: '' })
    expect(request).toHaveBeenCalledWith('/api/auth/me', { method: 'PATCH', body: { phone: null } })
  })

  it('a response in the wrong format: 伺服器回應的格式不正確', async () => {
    request.mockResolvedValue(me({ avatar_url: 5 }))
    await expect(updatePhone(null)).rejects.toMatchObject({ status: 0, message: '伺服器回應的格式不正確' })
  })

  it('request errors are passed on unchanged', async () => {
    const error = new Error('400')
    request.mockRejectedValue(error)
    await expect(updatePhone('0912-345-678')).rejects.toBe(error)
  })
})

describe('uploadAvatar', () => {
  // spectra-scenario: account-profile / Save phone and avatar
  it('sends the cropped JPEG as multipart field file to PUT /api/auth/me/avatar and returns avatar_url', async () => {
    request.mockResolvedValue({ avatar_url: 'https://files.test/b.jpg' })
    await expect(uploadAvatar(jpegDataUrl)).resolves.toBe('https://files.test/b.jpg')
    const [path, options] = request.mock.calls[0]
    expect(path).toBe('/api/auth/me/avatar')
    expect(options.method).toBe('PUT')
    expect(options.body).toBeInstanceOf(FormData)
    const file = (options.body as FormData).get('file') as File
    expect(file.type).toBe('image/jpeg')
    expect(file.name).toBe('avatar.jpg')
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x6a, 0x70, 0x65, 0x67]))
  })

  it.each([
    ['avatar_url is null', { avatar_url: null }],
    ['avatar_url is missing', {}],
    ['the response is not an object', null],
  ])('%s: 伺服器回應的格式不正確', async (_name, response) => {
    request.mockResolvedValue(response)
    await expect(uploadAvatar(jpegDataUrl)).rejects.toMatchObject({ status: 0, message: '伺服器回應的格式不正確' })
  })

  it.each([
    ['not a data URL', 'https://files.test/a.jpg'],
    ['not an image', 'data:text/plain;base64,aGk='],
  ])('%s: rejected without sending, like the backend INVALID_UPLOAD', async (_name, dataUrl) => {
    await expect(uploadAvatar(dataUrl)).rejects.toMatchObject({ status: 400, code: 'INVALID_UPLOAD' })
    expect(request).not.toHaveBeenCalled()
  })

  it('request errors are passed on unchanged', async () => {
    const error = new Error('413')
    request.mockRejectedValue(error)
    await expect(uploadAvatar(jpegDataUrl)).rejects.toBe(error)
  })
})

describe('removeAvatar', () => {
  // spectra-scenario: account-profile / Remove the avatar
  it('sends DELETE /api/auth/me/avatar', async () => {
    request.mockResolvedValue(undefined)
    await expect(removeAvatar()).resolves.toBeUndefined()
    expect(request).toHaveBeenCalledWith('/api/auth/me/avatar', { method: 'DELETE' })
  })

  it('request errors are passed on unchanged', async () => {
    const error = new Error('offline')
    request.mockRejectedValue(error)
    await expect(removeAvatar()).rejects.toBe(error)
  })
})
