import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../lib/api/client'
import type { User } from '../../../types'

/**
 * 假的後端：依路徑回傳 routes 裡的值（函式則呼叫它）；值是 Error 時丟出。
 * 回傳 Promise 的路由可以用來控制回應的時間。
 */
const calls: string[] = []
let routes: Record<string, unknown> = {}

vi.mock('../../../auth/authApi', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../auth/authApi')>()
  return {
    ...original,
    authorizedRequest: vi.fn(async (path: string) => {
      calls.push(path)
      if (!(path in routes)) throw new ApiError(404, 'not found')
      const route = routes[path]
      const value = typeof route === 'function' ? await (route as () => unknown)() : await route
      if (value instanceof Error) throw value
      return value
    }),
  }
})

const { createApiFileStore } = await import('./apiFileStore')

const sales: User = { id: 3, name: '王小明', role: 'employee', department: 'sales' }
const other: User = { id: 4, name: '李美玲', role: 'employee', department: 'hr' }
const admin: User = { id: 1, name: '系統管理員', role: 'admin', department: null }

const DEPARTMENTS = [
  { id: '1', name: 'hr', description: null },
  { id: '2', name: 'finance', description: null },
  { id: '3', name: 'sales', description: null },
  { id: '4', name: 'marketing', description: null },
  { id: '5', name: 'it', description: null },
]

let nextId = 100
function item(name: string, uploaderId = 3, uploaderName = '王小明') {
  nextId += 1
  return {
    id: String(nextId),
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
    uploader_id: String(uploaderId),
    uploader_name: uploaderName,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  }
}
const listing = (...items: unknown[]) => ({ can_upload: true, can_create_folder: true, items })

/** 等所有已排入的非同步工作跑完 */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

beforeEach(() => {
  calls.length = 0
  routes = { '/api/departments': DEPARTMENTS }
})

describe('API store：讀取檔案區', () => {
  // spectra-scenario: file-backend / Areas loaded for an employee
  it('員工讀取個人區、自己部門與每個專案的檔案區', async () => {
    routes['/api/files?area=personal'] = listing(item('個人報告'))
    routes['/api/files?area=department&department_id=3'] = listing(item('部門報告'))
    routes['/api/files?area=project&project_id=5'] = listing(item('專案五 A'), item('專案五 B'))
    routes['/api/files?area=project&project_id=8'] = listing(item('專案八'))
    const store = createApiFileStore()
    store.setViewer(sales, ['5', '8'])
    await settle()

    expect(calls.filter((path) => path.startsWith('/api/files')).sort()).toEqual([
      '/api/files?area=department&department_id=3',
      '/api/files?area=personal',
      '/api/files?area=project&project_id=5',
      '/api/files?area=project&project_id=8',
    ])
    const items = store.getSnapshot()
    expect(items.filter((it) => it.area.type === 'project' && it.area.projectId === '5')).toHaveLength(2)
    expect(items.find((it) => it.name === '部門報告')?.area).toEqual({ type: 'department', department: 'sales' })
    expect(items.find((it) => it.name === '個人報告')?.area).toEqual({ type: 'personal', ownerId: 3 })
    expect(store.areaStatus({ type: 'project', projectId: '8' })).toBe('ready')
    expect(store.uploaderName(3)).toBe('王小明')
  })

  it('管理員讀取全部部門', async () => {
    routes['/api/files?area=personal'] = listing()
    for (const department of DEPARTMENTS) routes[`/api/files?area=department&department_id=${department.id}`] = listing()
    const store = createApiFileStore()
    store.setViewer(admin, [])
    await settle()
    expect(calls.filter((path) => path.includes('area=department')).sort()).toEqual(
      DEPARTMENTS.map((department) => `/api/files?area=department&department_id=${department.id}`).sort(),
    )
    expect(store.areaStatus({ type: 'department', department: 'it' })).toBe('ready')
  })

  it('讀取中為 loading', async () => {
    const pending = deferred<unknown>()
    routes['/api/files?area=personal'] = () => pending.promise
    routes['/api/files?area=department&department_id=3'] = listing()
    const store = createApiFileStore()
    store.setViewer(sales, [])
    await settle()
    expect(store.areaStatus({ type: 'personal', ownerId: 3 })).toBe('loading')
    pending.resolve(listing())
    await settle()
    expect(store.areaStatus({ type: 'personal', ownerId: 3 })).toBe('ready')
  })

  // spectra-scenario: file-backend / Failed area keeps old items
  it('重新讀取失敗時保留舊資料，按重新載入再讀一次', async () => {
    routes['/api/files?area=personal'] = listing(item('一'), item('二'), item('三'))
    routes['/api/files?area=department&department_id=3'] = listing()
    const store = createApiFileStore()
    store.setViewer(sales, [])
    await settle()
    expect(store.getSnapshot()).toHaveLength(3)

    routes['/api/files?area=personal'] = new ApiError(0, '伺服器沒有回應')
    await store.reload()
    expect(store.getSnapshot()).toHaveLength(3)
    expect(store.areaStatus({ type: 'personal', ownerId: 3 })).toBe('failed')

    routes['/api/files?area=personal'] = listing(item('一'))
    calls.length = 0
    await store.reloadArea({ type: 'personal', ownerId: 3 })
    expect(calls).toEqual(['/api/files?area=personal'])
    expect(store.getSnapshot()).toHaveLength(1)
    expect(store.areaStatus({ type: 'personal', ownerId: 3 })).toBe('ready')
  })

  it('格式不對的回應視為讀取失敗', async () => {
    routes['/api/files?area=personal'] = listing({ id: 'x' })
    routes['/api/files?area=department&department_id=3'] = listing()
    const store = createApiFileStore()
    store.setViewer(sales, [])
    await settle()
    expect(store.areaStatus({ type: 'personal', ownerId: 3 })).toBe('failed')
  })

  it('部門清單讀不到時部門區為 failed，重新載入會再讀部門清單', async () => {
    routes['/api/departments'] = new ApiError(0, '無法連線到伺服器')
    routes['/api/files?area=personal'] = listing()
    const store = createApiFileStore()
    store.setViewer(sales, [])
    await settle()
    expect(store.areaStatus({ type: 'department', department: 'sales' })).toBe('failed')

    routes['/api/departments'] = DEPARTMENTS
    routes['/api/files?area=department&department_id=3'] = listing(item('部門報告'))
    await store.reloadArea({ type: 'department', department: 'sales' })
    expect(store.areaStatus({ type: 'department', department: 'sales' })).toBe('ready')
    expect(store.getSnapshot().map((it) => it.name)).toEqual(['部門報告'])
  })

  it('專案清單改變時讀取新的專案、移除不在清單的專案', async () => {
    routes['/api/files?area=personal'] = listing()
    routes['/api/files?area=department&department_id=3'] = listing()
    routes['/api/files?area=project&project_id=5'] = listing(item('專案五'))
    routes['/api/files?area=project&project_id=8'] = listing(item('專案八'))
    const store = createApiFileStore()
    store.setViewer(sales, ['5'])
    await settle()
    calls.length = 0
    store.setViewer(sales, ['8'])
    await settle()
    expect(calls).toEqual(['/api/files?area=project&project_id=8'])
    expect(store.getSnapshot().map((it) => it.name)).toEqual(['專案八'])
  })
})

describe('API store：專案尚未接後端', () => {
  // spectra-scenario: file-backend / Demo project id
  it('專案 id 不是數字時不送請求，狀態為 unavailable', async () => {
    routes['/api/files?area=personal'] = listing()
    routes['/api/files?area=department&department_id=3'] = listing()
    const store = createApiFileStore()
    store.setViewer(sales, ['website-refresh'])
    await settle()
    expect(calls.some((path) => path.includes('website-refresh'))).toBe(false)
    expect(store.areaStatus({ type: 'project', projectId: 'website-refresh' })).toBe('unavailable')
    await store.reloadArea({ type: 'project', projectId: 'website-refresh' })
    expect(calls.some((path) => path.includes('website-refresh'))).toBe(false)
  })
})

describe('API store：換人', () => {
  // spectra-scenario: file-backend / Late response of the previous user
  it('換人時清空，前一位的回應晚到時丟棄', async () => {
    const late = deferred<unknown>()
    routes['/api/files?area=personal'] = () => late.promise
    routes['/api/files?area=department&department_id=3'] = listing(item('業務部'))
    const store = createApiFileStore()
    store.setViewer(sales, [])
    await settle()
    expect(store.getSnapshot().map((it) => it.name)).toEqual(['業務部'])

    store.setViewer(null, [])
    expect(store.getSnapshot()).toEqual([])
    expect(store.uploaderName(3)).toBeUndefined()

    routes['/api/files?area=personal'] = listing(item('李美玲的檔案', 4, '李美玲'))
    routes['/api/files?area=department&department_id=1'] = listing()
    store.setViewer(other, [])
    await settle()
    late.resolve(listing(item('王小明的檔案')))
    await settle()
    expect(store.getSnapshot().map((it) => it.name)).toEqual(['李美玲的檔案'])
    expect(store.uploaderName(3)).toBeUndefined()
    expect(store.uploaderName(4)).toBe('李美玲')
  })

  it('同一區連續重讀時，較早送出的回應晚到不會蓋掉較新的結果', async () => {
    routes['/api/files?area=personal'] = listing()
    routes['/api/files?area=department&department_id=3'] = listing()
    const store = createApiFileStore()
    store.setViewer(sales, [])
    await settle()
    const slow = deferred<unknown>()
    routes['/api/files?area=personal'] = () => slow.promise
    const first = store.reloadArea({ type: 'personal', ownerId: 3 })
    await settle()
    routes['/api/files?area=personal'] = listing(item('新的'))
    await store.reloadArea({ type: 'personal', ownerId: 3 })
    slow.resolve(listing(item('舊的')))
    await first
    expect(store.getSnapshot().map((it) => it.name)).toEqual(['新的'])
  })

  it('同一位使用者重複呼叫不會重新讀取', async () => {
    routes['/api/files?area=personal'] = listing()
    routes['/api/files?area=department&department_id=3'] = listing()
    const store = createApiFileStore()
    store.setViewer(sales, [])
    await settle()
    calls.length = 0
    store.setViewer({ ...sales }, [])
    await settle()
    expect(calls).toEqual([])
  })

  it('有變動時通知訂閱者', async () => {
    routes['/api/files?area=personal'] = listing(item('一'))
    routes['/api/files?area=department&department_id=3'] = listing()
    const store = createApiFileStore()
    const listener = vi.fn()
    store.subscribe(listener)
    store.setViewer(sales, [])
    await settle()
    expect(listener).toHaveBeenCalled()
  })
})
