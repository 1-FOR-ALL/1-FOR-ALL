import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type ApiRequestOptions } from '../../../lib/api/client'
import type { User } from '../../../types'

/** 後端模式的寫入動作（Write actions call the backend） */

const calls: { path: string; options: Omit<ApiRequestOptions, 'token'> }[] = []
let routes: Record<string, unknown> = {}

vi.mock('../../../auth/authApi', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../auth/authApi')>()
  return {
    ...original,
    authorizedRequest: vi.fn(async (path: string, options: Omit<ApiRequestOptions, 'token'> = {}) => {
      calls.push({ path, options })
      const key = `${options.method ?? 'GET'} ${path}`
      if (!(key in routes)) throw new ApiError(404, 'not found')
      const value = routes[key]
      if (value instanceof Error) throw value
      return value
    }),
  }
})

const { createApiFileStore } = await import('./apiFileStore')
const { setFileStore } = await import('./fileStore')
const actions = await import('./actions')

const sales: User = { id: 3, name: '王小明', role: 'employee', department: 'sales' }

function dto(id: string, name: string, extra: Record<string, unknown> = {}) {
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
    date: '2026-12-01',
    size: 10,
    mime_type: 'application/pdf',
    template: null,
    confidential: false,
    uploader_id: '3',
    uploader_name: '王小明',
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...extra,
  }
}
const listing = (...items: unknown[]) => ({ can_upload: true, can_create_folder: true, items })
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const personal = { type: 'personal', ownerId: 3 } as const
const writes = () => calls.filter((call) => call.options.method && call.options.method !== 'GET')

let store: ReturnType<typeof createApiFileStore>

beforeEach(async () => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  calls.length = 0
  routes = {
    'GET /api/departments': [{ id: '3', name: 'sales' }],
    'GET /api/files?area=department&department_id=3': listing(),
    'GET /api/files?area=personal': listing(
      dto('11', '報告'),
      dto('20', '資料夾', { kind: 'folder', ext: '', category: null, version: null, date: null, size: null, mime_type: null }),
      dto('21', '內容一', { parent_id: '20' }),
      dto('22', '內容二', { parent_id: '20' }),
      dto('40', '週會', { kind: 'doc', ext: '', category: '文件', mime_type: null }),
    ),
  }
  store = createApiFileStore()
  setFileStore(store)
  store.setViewer(sales, [])
  await settle()
  calls.length = 0
})

afterEach(() => {
  vi.unstubAllEnvs()
  setFileStore(null)
})

describe('後端模式的寫入', () => {
  it('新增資料夾送出檔案區與上層資料夾，成功後重讀', async () => {
    routes['POST /api/files/folders'] = dto('30', '設計稿', { kind: 'folder', ext: '', date: null, category: null })
    const result = await actions.createFolder(personal, '20', '  設計稿 ', 3)
    expect(result).toMatchObject({ ok: true, value: { id: '30', name: '設計稿', kind: 'folder' } })
    expect(writes()).toEqual([
      { path: '/api/files/folders', options: { method: 'POST', body: { area: 'personal', parent_id: 20, name: '設計稿' } } },
    ])
    expect(calls.some((call) => call.path === '/api/files?area=personal')).toBe(true)
  })

  it('部門區的資料夾帶部門 id', async () => {
    routes['POST /api/files/folders'] = dto('31', '週報', { kind: 'folder', ext: '', date: null, category: null })
    await actions.createFolder({ type: 'department', department: 'sales' }, null, '週報', 3)
    expect(writes()[0].options.body).toEqual({ area: 'department', department_id: 3, parent_id: null, name: '週報' })
  })

  it('資料夾同名時顯示資料夾的訊息', async () => {
    routes['POST /api/files/folders'] = new ApiError(409, 'exists', 'NAME_TAKEN')
    expect(await actions.createFolder(personal, null, '資料夾', 3)).toEqual({ ok: false, error: '此位置已有同名資料夾，請改用其他名稱' })
  })

  it('沒有輸入名稱時不送出', async () => {
    expect(await actions.createFolder(personal, null, '  ', 3)).toEqual({ ok: false, error: '請輸入資料夾名稱' })
    expect(writes()).toEqual([])
  })

  // spectra-scenario: file-backend / Rename conflict
  it('重新命名遇到同名時顯示訊息，清單維持原名', async () => {
    routes['PATCH /api/files/11'] = new ApiError(409, 'exists', 'NAME_TAKEN')
    const result = await actions.renameItem('11', '計畫', 3)
    expect(result).toEqual({ ok: false, error: '檔名已存在，請改用其他名稱' })
    expect(writes()).toEqual([{ path: '/api/files/11', options: { method: 'PATCH', body: { name: '計畫' } } }])
    expect(store.getSnapshot().find((item) => item.id === '11')?.name).toBe('報告')
  })

  it('重新命名成功回傳後端的項目', async () => {
    routes['PATCH /api/files/11'] = dto('11', '計畫')
    expect(await actions.renameItem('11', '計畫', 3)).toMatchObject({ ok: true, value: { id: '11', name: '計畫' } })
  })

  // spectra-scenario: file-backend / Delete a folder
  it('刪除資料夾回報含內容的項目數並重讀', async () => {
    routes['DELETE /api/files/20'] = undefined
    const result = await actions.deleteItem('20', sales)
    expect(result).toEqual({ ok: true, value: 3 })
    expect(writes()).toEqual([{ path: '/api/files/20', options: { method: 'DELETE' } }])
    expect(calls.some((call) => call.path === '/api/files?area=personal')).toBe(true)
  })

  it('刪除失敗時清單不變', async () => {
    routes['DELETE /api/files/20'] = new ApiError(403, 'no', 'FOLDER_NOT_DELETABLE')
    expect(await actions.deleteItem('20', sales)).toEqual({ ok: false, error: '資料夾內有您無法刪除的項目，無法刪除整個資料夾' })
    expect(store.getSnapshot()).toHaveLength(5)
  })

  it('新增文件送出模板、標題、日期與內文', async () => {
    routes['POST /api/files/documents'] = dto('40', '週會', { kind: 'doc', ext: '', version: 'v1.0', category: '文件' })
    const result = await actions.createDocument(
      personal,
      null,
      { template: 'meeting', title: ' 週會 ', date: '2026-12-30', body: '內容' },
      3,
    )
    expect(result).toMatchObject({ ok: true, value: { id: '40', kind: 'doc', ext: '.docx' } })
    expect(writes()[0]).toEqual({
      path: '/api/files/documents',
      options: {
        method: 'POST',
        body: { area: 'personal', parent_id: null, template: 'meeting', title: '週會', date: '2026-12-30', body: '內容' },
      },
    })
  })

  it('編輯文件帶開始編輯時的版本，版本衝突時顯示衝突訊息', async () => {
    routes['PUT /api/files/documents/40'] = new ApiError(409, 'stale', 'STALE_DATA')
    const result = await actions.saveDocumentEdit('40', { template: 'blank', title: '週會', date: '2026-12-30', body: '新' }, 'v1.0', 3)
    expect(result).toEqual({ ok: false, error: '這份文件已在其他地方儲存了新版本' })
    expect(writes()[0].options.body).toEqual({ template: 'blank', title: '週會', date: '2026-12-30', body: '新', version: 'v1.0' })
  })

  it('派發照實送出 notify，成功回傳空陣列', async () => {
    routes['POST /api/files/dispatch'] = { file_count: 1, recipient_count: 2 }
    const result = await actions.dispatchFiles(['11'], [7, 8], 3, { notify: true })
    expect(result).toEqual({ ok: true, value: [] })
    expect(writes()).toEqual([
      { path: '/api/files/dispatch', options: { method: 'POST', body: { file_ids: [11], recipient_ids: [7, 8], notify: true } } },
    ])
  })

  it('派發時來源檔案已不存在', async () => {
    routes['POST /api/files/dispatch'] = new ApiError(404, 'File not found')
    expect(await actions.dispatchFiles(['11'], [7], 3)).toEqual({ ok: false, error: '部分檔案已不存在，請重新選取要派發的檔案' })
  })

  it.each([
    ['21 個檔案', Array.from({ length: 21 }, (_, i) => String(i + 1)), [7]],
    ['201 位對象', ['11'], Array.from({ length: 201 }, (_, i) => i + 1)],
  ])('派發超過上限（%s）時不送出', async (_label, files, recipients) => {
    const result = await actions.dispatchFiles(files, recipients, 3)
    expect(result).toEqual({ ok: false, error: '一次最多派發 20 個檔案、200 位對象' })
    expect(writes()).toEqual([])
  })

  it('20 個檔案、200 位對象可以派發', async () => {
    routes['POST /api/files/dispatch'] = { file_count: 20, recipient_count: 200 }
    const files = Array.from({ length: 20 }, (_, i) => String(i + 1))
    const recipients = Array.from({ length: 200 }, (_, i) => i + 1)
    expect(await actions.dispatchFiles(files, recipients, 3)).toEqual({ ok: true, value: [] })
  })

  it('401 時不產生檔案管理的訊息', async () => {
    routes['PATCH /api/files/11'] = new ApiError(401, 'expired')
    expect(await actions.renameItem('11', '計畫', 3)).toEqual({ ok: false, error: '' })
  })
})

describe('後端模式的複製', () => {
  // spectra-scenario: file-operations / Copy in backend mode
  it('呼叫複製 API，副本立即出現在清單', async () => {
    routes['POST /api/files/11/copy'] = dto('50', '報告 (副本)')
    routes['GET /api/files?area=personal'] = new Promise(() => {})
    const result = await actions.copyItem('11', 3)
    expect(result).toMatchObject({ ok: true, value: { id: '50', name: '報告 (副本)', ext: '.pdf' } })
    expect(writes()).toEqual([{ path: '/api/files/11/copy', options: { method: 'POST' } }])
    expect(store.getSnapshot().map((item) => item.name)).toContain('報告 (副本)')
  })

  it.each([
    ['資料夾', new ApiError(400, 'Folders cannot be copied', 'FOLDER_NOT_COPYABLE'), '資料夾不能複製'],
    ['沒有權限', new ApiError(403, 'no', 'NOT_ALLOWED'), '您沒有權限執行此操作'],
    ['專案已封存', new ApiError(409, 'archived', 'PROJECT_ARCHIVED'), '專案已封存，檔案只能檢視；復原專案後才能異動。'],
    ['來源已刪除', new ApiError(404, 'File not found'), '找不到此項目，可能已被刪除'],
  ])('複製失敗（%s）時顯示訊息，清單不變', async (_label, error, message) => {
    routes['POST /api/files/11/copy'] = error
    expect(await actions.copyItem('11', 3)).toEqual({ ok: false, error: message })
    expect(store.getSnapshot()).toHaveLength(5)
  })
})

describe('先用回應更新清單，背景重讀', () => {
  /** 讓之後的清單重讀一直不回應 */
  const hangReload = () => {
    routes['GET /api/files?area=personal'] = new Promise(() => {})
  }
  const names = () => store.getSnapshot().map((item) => item.name)

  // spectra-scenario: file-backend / Result shown before the reload
  it('重新命名：重讀還沒完成時清單已顯示新名稱，仍有送出重讀', async () => {
    routes['PATCH /api/files/11'] = dto('11', '計畫')
    hangReload()
    const result = await actions.renameItem('11', '計畫', 3)
    expect(result.ok).toBe(true)
    expect(names()).toContain('計畫')
    expect(names()).not.toContain('報告')
    await settle()
    expect(calls.some((call) => call.path === '/api/files?area=personal')).toBe(true)
  })

  it('新增資料夾與文件：立即出現在清單', async () => {
    routes['POST /api/files/folders'] = dto('30', '設計稿', { kind: 'folder', ext: '', date: null, category: null })
    routes['POST /api/files/documents'] = dto('41', '週報', { kind: 'doc', ext: '', category: '文件' })
    hangReload()
    await actions.createFolder(personal, null, '設計稿', 3)
    await actions.createDocument(personal, null, { template: 'blank', title: '週報', date: '2026-12-30', body: '' }, 3)
    expect(names()).toEqual(expect.arrayContaining(['設計稿', '週報']))
  })

  it('刪除資料夾：資料夾與內容立即消失', async () => {
    routes['DELETE /api/files/20'] = undefined
    hangReload()
    expect(await actions.deleteItem('20', sales)).toEqual({ ok: true, value: 3 })
    expect(names()).toEqual(['報告', '週會'])
  })

  it('編輯文件：立即換成新版本', async () => {
    routes['PUT /api/files/documents/40'] = dto('40', '週會', { kind: 'doc', ext: '', category: '文件', version: 'v1.1' })
    hangReload()
    await actions.saveDocumentEdit('40', { template: 'blank', title: '週會', date: '2026-12-30', body: '新' }, 'v1.0', 3)
    expect(store.getSnapshot().find((item) => item.id === '40')?.version).toBe('v1.1')
  })

  it('較早送出的重讀晚到時不蓋掉剛改好的名稱', async () => {
    let finishOld!: (value: unknown) => void
    routes['GET /api/files?area=personal'] = new Promise((resolve) => (finishOld = resolve))
    const oldReload = store.reload()
    await settle()
    routes['GET /api/files?area=personal'] = new Promise(() => {})
    routes['PATCH /api/files/11'] = dto('11', '計畫')
    await actions.renameItem('11', '計畫', 3)
    finishOld(listing(dto('11', '報告')))
    await oldReload
    expect(names()).toContain('計畫')
  })
})

// 審查（#152 andy 2）：前一個帳號晚到的寫入回應不能放進新帳號的清單
describe('換人後才回來的寫入回應', () => {
  const other: User = { id: 7, name: '李小華', role: 'employee', department: 'sales' }
  const listReads = () => calls.filter((call) => call.path.startsWith('/api/files?'))

  /** A 新增文件、回應先停住；回傳放行的函式 */
  function pendingCreate() {
    let release: () => void = () => {}
    routes['POST /api/files/documents'] = new Promise((resolve) => {
      release = () =>
        resolve(dto('50', '晚到的文件', { kind: 'doc', ext: '', category: '文件', uploader_id: '3', uploader_name: '王小明' }))
    })
    const result = actions.createDocument(personal, null, { template: 'blank', title: '晚到的文件', date: '2026-12-30', body: '' }, 3)
    return { result, release: () => release() }
  }

  // spectra-scenario: file-backend / Late write response of the previous user
  it('A 新增文件的回應在 B 讀完清單後才到：B 的清單與上傳者姓名都沒有 A 的資料，也不多送重讀', async () => {
    const { result, release } = pendingCreate()
    await settle()
    // B 在同一個分頁登入、打開檔案管理：B 的個人區是空的
    routes['GET /api/files?area=personal'] = listing()
    store.setViewer(other, [])
    await settle()
    expect(store.getSnapshot()).toEqual([])
    calls.length = 0

    release()
    expect(await result).toEqual({ ok: false, error: '' })
    await settle()
    expect(store.getSnapshot()).toEqual([])
    expect(store.uploaderName(3)).toBeUndefined()
    expect(listReads()).toEqual([])
  })

  it('同一位使用者登出再登入（換了登入憑證）：舊的回應也丟棄', async () => {
    const { writeApiSession, clearApiSession } = await import('../../../auth/apiSession')
    writeApiSession({ token: 'first', expiresAt: Date.now() + 60_000, user: sales })
    try {
      const { result, release } = pendingCreate()
      await settle()
      writeApiSession({ token: 'second', expiresAt: Date.now() + 60_000, user: sales })
      calls.length = 0
      release()
      expect(await result).toEqual({ ok: false, error: '' })
      await settle()
      expect(store.getSnapshot().some((item) => item.id === '50')).toBe(false)
      expect(listReads()).toEqual([])
    } finally {
      clearApiSession()
    }
  })

  it('同一次登入時照常放進清單', async () => {
    const { result, release } = pendingCreate()
    release()
    expect(await result).toMatchObject({ ok: true, value: { id: '50' } })
    expect(store.getSnapshot().some((item) => item.id === '50')).toBe(true)
  })
})

// 審查（#152 zxc 建議 3）：派發失敗時不必等所有檔案區重讀
describe('派發失敗後的重讀', () => {
  const listReads = () => calls.filter((call) => call.path.startsWith('/api/files?')).map((call) => call.path)

  it('對象無效、連線失敗時不重讀，直接回傳訊息', async () => {
    routes['POST /api/files/dispatch'] = new ApiError(400, 'invalid', 'INVALID_RECIPIENT')
    expect(await actions.dispatchFiles(['11'], [7], 3)).toEqual({ ok: false, error: '部分對象已停用或不存在，請重新選擇派發對象' })
    routes['POST /api/files/dispatch'] = new ApiError(0, '無法連線')
    expect((await actions.dispatchFiles(['11'], [7], 3)).ok).toBe(false)
    expect(listReads()).toEqual([])
  })

  it('來源已不存在時只重讀來源所在的檔案區', async () => {
    routes['POST /api/files/dispatch'] = new ApiError(404, 'File not found')
    await actions.dispatchFiles(['11', '21'], [7], 3)
    expect(listReads()).toEqual(['/api/files?area=personal'])
  })
})

// 審查（#152 zxc 建議 2）：超過後端上限時先在前端擋下，不送出
describe('欄位上限', () => {
  const long = '名'.repeat(101)

  it('資料夾、重新命名的名稱超過 100 字時不送出', async () => {
    expect(await actions.createFolder(personal, null, long, 3)).toEqual({ ok: false, error: '名稱最多 100 字' })
    expect(await actions.renameItem('11', long, 3)).toEqual({ ok: false, error: '名稱最多 100 字' })
    expect(writes()).toEqual([])
  })

  it('文件的主題名稱、內文字數與日期超過上限時列出原因', () => {
    expect(actions.validateDocument({ template: 'blank', title: long, date: '2101-01-01', body: 'a'.repeat(20_001) })).toEqual({
      title: '名稱最多 100 字',
      date: '日期需介於 1900-01-01 到 2100-12-31',
      body: '內文最多 20,000 字',
    })
    expect(actions.validateDocument({ template: 'blank', title: '名'.repeat(100), date: '2100-12-31', body: 'a'.repeat(20_000) })).toEqual(
      {},
    )
  })
})
