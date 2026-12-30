import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type ApiRequestOptions } from '../../../lib/api/client'

/** 記下每次 authorizedRequest 的路徑與選項，回傳 respond 的結果 */
const calls: { path: string; options: Omit<ApiRequestOptions, 'token'> }[] = []
let respond: (path: string) => unknown = () => undefined

vi.mock('../../../auth/authApi', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../auth/authApi')>()
  return {
    ...original,
    authorizedRequest: vi.fn(async (path: string, options: Omit<ApiRequestOptions, 'token'> = {}) => {
      calls.push({ path, options })
      const result = respond(path)
      if (result instanceof Error) throw result
      return result
    }),
  }
})

const api = await import('./apiCalls')
const { fileErrorMessage } = await import('./apiErrors')

beforeEach(() => {
  calls.length = 0
  respond = () => undefined
})

const last = () => calls[calls.length - 1]

describe('檔案 API 呼叫', () => {
  it('讀取個人、部門、專案檔案區', async () => {
    respond = () => ({ can_upload: true, can_create_folder: false, items: [] })
    await api.listArea({ area: 'personal' })
    await api.listArea({ area: 'department', department_id: 2 })
    await api.listArea({ area: 'project', project_id: 5 })
    expect(calls.map((call) => [call.path, call.options.method ?? 'GET'])).toEqual([
      ['/api/files?area=personal', 'GET'],
      ['/api/files?area=department&department_id=2', 'GET'],
      ['/api/files?area=project&project_id=5', 'GET'],
    ])
  })

  it('檔案區清單回傳權限與項目', async () => {
    respond = () => ({ can_upload: true, can_create_folder: false, items: [{ id: '1' }] })
    expect(await api.listArea({ area: 'personal' })).toEqual({ canUpload: true, canCreateFolder: false, items: [{ id: '1' }] })
  })

  it('檔案區清單格式不對時丟出格式錯誤', async () => {
    respond = () => ({ items: 'none' })
    await expect(api.listArea({ area: 'personal' })).rejects.toMatchObject({ status: 0, message: '伺服器回應的格式不正確' })
  })

  it('上傳：位置放在網址參數，欄位放在 FormData', async () => {
    respond = () => ({ id: '9' })
    const file = new File(['abc'], '報告.PDF', { type: 'application/pdf' })
    await api.uploadFile({ area: 'department', department_id: 3 }, '7', {
      file,
      name: '報告',
      category: '報告',
      version: '',
      date: '2026-12-30',
    })
    expect(last().path).toBe('/api/files/upload?area=department&department_id=3&parent_id=7')
    expect(last().options.method).toBe('POST')
    const form = last().options.body as FormData
    expect(form).toBeInstanceOf(FormData)
    expect((form.get('file') as File).name).toBe('報告.PDF')
    expect([form.get('name'), form.get('category'), form.get('version'), form.get('date')]).toEqual(['報告', '報告', '', '2026-12-30'])
  })

  it('上傳到根目錄時不帶 parent_id', async () => {
    respond = () => ({ id: '9' })
    await api.uploadFile({ area: 'personal' }, null, {
      file: new File(['a'], 'a.txt'),
      name: 'a',
      category: '其他',
      version: '',
      date: '2026-12-30',
    })
    expect(last().path).toBe('/api/files/upload?area=personal')
  })

  it('新增資料夾與文件：檔案區與上層資料夾放在 JSON 本文', async () => {
    respond = () => ({ id: '9' })
    await api.createFolder({ area: 'project', project_id: 5 }, '4', '設計稿')
    expect(last()).toEqual({
      path: '/api/files/folders',
      options: { method: 'POST', body: { area: 'project', project_id: 5, parent_id: 4, name: '設計稿' } },
    })
    await api.createDocument({ area: 'personal' }, null, { template: 'meeting', title: '週會', date: '2026-12-30', body: '內容' })
    expect(last()).toEqual({
      path: '/api/files/documents',
      options: {
        method: 'POST',
        body: { area: 'personal', parent_id: null, template: 'meeting', title: '週會', date: '2026-12-30', body: '內容' },
      },
    })
  })

  it('編輯文件帶開始編輯時的版本', async () => {
    respond = () => ({ id: '9' })
    await api.saveDocument('9', { template: 'blank', title: '週會', date: '2026-12-30', body: '新內容' }, 'v1.2')
    expect(last()).toEqual({
      path: '/api/files/documents/9',
      options: { method: 'PUT', body: { template: 'blank', title: '週會', date: '2026-12-30', body: '新內容', version: 'v1.2' } },
    })
  })

  it('單一項目、重新命名、刪除', async () => {
    respond = () => ({ id: '9' })
    await api.getItem('9')
    expect(last()).toEqual({ path: '/api/files/9', options: {} })
    await api.renameItem('9', '新名稱')
    expect(last()).toEqual({ path: '/api/files/9', options: { method: 'PATCH', body: { name: '新名稱' } } })
    await api.deleteItem('9')
    expect(last()).toEqual({ path: '/api/files/9', options: { method: 'DELETE' } })
  })

  it('下載網址：預覽帶 inline=true，下載帶 inline=false', async () => {
    respond = () => ({ url: 'https://storage.example/a', inline: true, expires_in: 300 })
    expect(await api.downloadUrl('9', true)).toBe('https://storage.example/a')
    expect(last().path).toBe('/api/files/9/download?inline=true')
    await api.downloadUrl('9', false)
    expect(last().path).toBe('/api/files/9/download?inline=false')
  })

  it('下載網址不是字串時丟出格式錯誤', async () => {
    respond = () => ({ url: null })
    await expect(api.downloadUrl('9', false)).rejects.toMatchObject({ status: 0 })
  })

  it('派發：id 轉數字，notify 照實送出', async () => {
    respond = () => ({ file_count: 1, recipient_count: 2 })
    await api.dispatchFiles(['12', '13'], [7, 8], true)
    expect(last()).toEqual({
      path: '/api/files/dispatch',
      options: { method: 'POST', body: { file_ids: [12, 13], recipient_ids: [7, 8], notify: true } },
    })
  })

  it('部門清單轉成部門代號對 id', async () => {
    respond = () => [
      { id: '1', name: 'HR', description: null },
      { id: '3', name: 'sales', description: null },
      { id: '9', name: 'legal', description: null },
    ]
    expect(await api.listDepartments()).toEqual(
      new Map([
        ['hr', 1],
        ['sales', 3],
      ]),
    )
    expect(last().path).toBe('/api/departments')
  })

  it('通訊錄轉成 User，格式不對的那一筆略過', async () => {
    respond = () => [
      {
        id: '7',
        employee_no: 'E7',
        name: '陳志豪',
        email: 'a@b.c',
        avatar_url: null,
        job_grade: 'manager',
        department_id: '3',
        department: 'sales',
      },
      {
        id: 'x',
        employee_no: 'E8',
        name: '格式錯誤',
        email: null,
        avatar_url: null,
        job_grade: 'staff',
        department_id: null,
        department: null,
      },
    ]
    expect(await api.listDirectory()).toEqual([{ id: 7, name: '陳志豪', role: 'manager', department: 'sales' }])
    expect(last().path).toBe('/api/directory')
  })
})

describe('後端錯誤訊息', () => {
  const error = (status: number, code?: string, errors: { field: string; message: string }[] = []) =>
    new ApiError(status, 'x', code, errors)

  // spectra-scenario: file-backend / Error message mapping
  // spectra-scenario: file-backend / Error message mapping / error messages
  it.each([
    ['資料夾同名', error(409, 'NAME_TAKEN'), { target: 'folder' as const }, '此位置已有同名資料夾，請改用其他名稱'],
    ['檔案同名', error(409, 'NAME_TAKEN'), { target: 'file' as const }, '檔名已存在，請改用其他名稱'],
    ['資料夾已不存在', error(404, 'FOLDER_NOT_FOUND'), {}, '存放位置的資料夾已不存在，請重新選擇存放位置'],
    ['專案已封存', error(409, 'PROJECT_ARCHIVED'), {}, '專案已封存，檔案只能檢視；復原專案後才能異動。'],
    ['文件版本衝突', error(409, 'STALE_DATA'), {}, '這份文件已在其他地方儲存了新版本'],
    ['沒有權限', error(403, 'NOT_ALLOWED'), {}, '您沒有權限執行此操作'],
    ['資料夾內有不能刪的項目', error(403, 'FOLDER_NOT_DELETABLE'), {}, '資料夾內有您無法刪除的項目，無法刪除整個資料夾'],
    ['派發對象無效', error(400, 'INVALID_RECIPIENT'), {}, '部分對象已停用或不存在，請重新選擇派發對象'],
    ['派發時找不到檔案', error(404), { during: 'dispatch' as const }, '部分檔案已不存在，請重新選取要派發的檔案'],
    ['找不到項目', error(404), {}, '找不到此項目，可能已被刪除'],
    [
      '欄位驗證',
      error(400, 'VALIDATION_ERROR', [{ field: 'name', message: 'Too long' }]),
      {},
      '資料格式不正確：名稱不符合規定，請檢查後再試',
    ],
    ['不認得的欄位', error(400, 'VALIDATION_ERROR', [{ field: 'other', message: 'Invalid' }]), {}, '資料格式不正確，請檢查後再試'],
    ['連不上伺服器', error(0), {}, '無法連線到伺服器，請稍後再試'],
    ['其他錯誤', error(500), {}, '操作失敗，請稍後再試'],
    ['不是 ApiError', new Error('boom'), {}, '操作失敗，請稍後再試'],
  ])('%s', (_label, failure, context, message) => {
    expect(fileErrorMessage(failure, context)).toBe(message)
  })

  // spectra-scenario: file-backend / Error message mapping / error messages
  it('401 不產生檔案管理的訊息', () => {
    expect(fileErrorMessage(error(401), {})).toBeNull()
  })
})
