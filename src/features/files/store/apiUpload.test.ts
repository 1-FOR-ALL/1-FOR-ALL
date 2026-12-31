import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type ApiRequestOptions } from '../../../lib/api/client'
import type { User } from '../../../types'
import type { StorageLocation } from '../domain/locations'
import type { UploadEntry } from './upload'

/** 後端模式的上傳（Uploading files to the backend） */

const calls: { path: string; form?: FormData }[] = []
/** 依檔名決定上傳的回應；值是 Promise 時可控制回應時間 */
let uploads: Record<string, unknown> = {}

vi.mock('../../../auth/authApi', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../auth/authApi')>()
  return {
    ...original,
    authorizedRequest: vi.fn(async (path: string, options: Omit<ApiRequestOptions, 'token'> = {}) => {
      const form = options.body instanceof FormData ? options.body : undefined
      calls.push({ path, form })
      if (path === '/api/departments') return [{ id: '3', name: 'sales' }]
      if (path.startsWith('/api/files?')) return { can_upload: true, can_create_folder: true, items: [] }
      if (path.startsWith('/api/files/upload')) {
        const name = (form?.get('file') as File).name
        const value = await uploads[name]
        if (value instanceof Error) throw value
        return value
      }
      throw new ApiError(404, 'not found')
    }),
  }
})

const { createApiFileStore } = await import('./apiFileStore')
const { setFileStore } = await import('./fileStore')
const { uploadEntries } = await import('./upload')

const sales: User = { id: 3, name: '王小明', role: 'employee', department: 'sales' }
const personalRoot: StorageLocation = { key: 'personal:3:', label: '個人檔案區', area: { type: 'personal', ownerId: 3 }, parentId: null }

function created(id: string, name: string) {
  return {
    id,
    kind: 'file',
    area: 'personal',
    department_id: null,
    project_id: null,
    parent_id: null,
    name,
    ext: '.pdf',
    category: '報告',
    version: 'v1.0',
    date: '2026-12-30',
    size: 3,
    mime_type: 'application/pdf',
    template: null,
    confidential: false,
    uploader_id: '3',
    uploader_name: '王小明',
    created_at: '2026-12-30T00:00:00Z',
    updated_at: '2026-12-30T00:00:00Z',
  }
}

function entry(name: string, location = personalRoot): UploadEntry {
  return {
    id: `sel-${name}`,
    file: new File(['abc'], `${name}.pdf`, { type: 'application/pdf' }),
    form: { name, locationKey: location.key, category: '報告', version: 'v1.0', date: '2026-12-30' },
    location,
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const uploadCalls = () => calls.filter((call) => call.path.startsWith('/api/files/upload'))

beforeEach(async () => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  calls.length = 0
  uploads = {}
  const store = createApiFileStore()
  setFileStore(store)
  store.setViewer(sales, [])
  await settle()
  calls.length = 0
})

afterEach(() => {
  vi.unstubAllEnvs()
  setFileStore(null)
})

describe('後端模式的上傳', () => {
  // spectra-scenario: file-backend / One file fails
  it('第二個檔案逾時：第一、三個成功，只重試第二個', async () => {
    uploads = { 'A.pdf': created('1', 'A'), 'B.pdf': new ApiError(0, '伺服器沒有回應'), 'C.pdf': created('3', 'C') }
    const entries = [entry('A'), entry('B'), entry('C')]
    const outcome = await uploadEntries(entries, 3)
    expect(outcome.succeeded.map((item) => item.name)).toEqual(['A', 'C'])
    expect(outcome.failed.map((failed) => failed.id)).toEqual(['sel-B'])
    expect(outcome.conflicts).toEqual([])
    expect(outcome.saveError).toBe('無法連線到伺服器，請稍後再試。以下檔案上傳失敗，請重新上傳：')

    calls.length = 0
    uploads = { 'B.pdf': created('2', 'B') }
    const retry = await uploadEntries(outcome.failed, 3)
    expect(uploadCalls().map((call) => (call.form?.get('file') as File).name)).toEqual(['B.pdf'])
    expect(retry.failed).toEqual([])
  })

  it('依序送出：上一個回應之後才送下一個', async () => {
    let releaseFirst!: (value: unknown) => void
    uploads = { 'A.pdf': new Promise((resolve) => (releaseFirst = resolve)), 'B.pdf': created('2', 'B') }
    const running = uploadEntries([entry('A'), entry('B')], 3)
    await settle()
    expect(uploadCalls()).toHaveLength(1)
    releaseFirst(created('1', 'A'))
    await running
    expect(uploadCalls().map((call) => (call.form?.get('file') as File).name)).toEqual(['A.pdf', 'B.pdf'])
  })

  it('送出的欄位與位置', async () => {
    uploads = { 'A.pdf': created('1', 'A') }
    const folder: StorageLocation = {
      key: 'department:sales:7',
      label: '部門檔案區 / 週報',
      area: { type: 'department', department: 'sales' },
      parentId: '7',
    }
    await uploadEntries(
      [{ ...entry('A', folder), form: { name: ' A ', locationKey: folder.key, category: '報告', version: '', date: '2026-12-30' } }],
      3,
    )
    const call = uploadCalls()[0]
    expect(call.path).toBe('/api/files/upload?area=department&department_id=3&parent_id=7')
    expect([call.form?.get('name'), call.form?.get('category'), call.form?.get('version'), call.form?.get('date')]).toEqual([
      'A',
      '報告',
      '',
      '2026-12-30',
    ])
  })

  it('同名列入 conflicts，成功後重讀目標檔案區', async () => {
    uploads = { 'A.pdf': new ApiError(409, 'exists', 'NAME_TAKEN'), 'B.pdf': created('2', 'B') }
    const outcome = await uploadEntries([entry('A'), entry('B')], 3)
    expect(outcome.conflicts.map((conflict) => conflict.id)).toEqual(['sel-A'])
    expect(outcome.failed.map((failed) => failed.id)).toEqual(['sel-A'])
    expect(outcome.saveError).toBeUndefined()
    expect(calls[calls.length - 1].path).toBe('/api/files?area=personal')
  })
})

// 審查（#152 andy 1）：換帳號後不能用新登入者的憑證送出前一位的檔案
describe('上傳途中換人', () => {
  const other: User = { id: 7, name: '李小華', role: 'employee', department: 'sales' }

  // spectra-scenario: file-backend / Upload batch when the user changes
  it.each([
    ['成功', () => created('61', '第一份')],
    ['失敗', () => new ApiError(0, '無法連線')],
  ])('第一個檔案的回應在 B 登入後才到（%s）：只送出一次上傳，B 的清單沒有 A 的檔案', async (_label, answer) => {
    const { getApiFileStore } = await import('./fileStore')
    let release: () => void = () => {}
    uploads['第一份.pdf'] = new Promise((resolve) => (release = () => resolve(answer())))
    uploads['第二份.pdf'] = created('62', '第二份')
    const uploading = uploadEntries([entry('第一份'), entry('第二份')], 3)
    await settle()
    getApiFileStore()!.setViewer(other, [])
    await settle()

    release()
    const outcome = await uploading
    await settle()
    expect(uploadCalls()).toHaveLength(1)
    expect(outcome.failed.map((item) => item.id)).toContain('sel-第二份')
    expect(getApiFileStore()!.getSnapshot()).toEqual([])
  })

  it('A 登出（登入憑證清除）後不再送出剩下的檔案', async () => {
    const { writeApiSession, clearApiSession } = await import('../../../auth/apiSession')
    writeApiSession({ token: 'a', expiresAt: Date.now() + 60_000, user: sales })
    let release: () => void = () => {}
    uploads['第一份.pdf'] = new Promise((resolve) => (release = () => resolve(created('61', '第一份'))))
    uploads['第二份.pdf'] = created('62', '第二份')
    const uploading = uploadEntries([entry('第一份'), entry('第二份')], 3)
    await settle()
    clearApiSession()
    release()
    await uploading
    expect(uploadCalls()).toHaveLength(1)
  })
})
