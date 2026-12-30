// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../../auth/currentUserContext'
import { ApiError } from '../../../lib/api/client'
import type { User } from '../../../types'
import type { FileItem } from '../domain/types'

/*
 * 後端模式的切換（Backend mode selection）：getFileStore() 依 VITE_API_BASE_URL 回傳 API store 或本機 store，
 * useFileItems() 以目前登入者讀取後端資料。
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const calls: string[] = []
let routes: Record<string, unknown> = {}

vi.mock('../../../auth/authApi', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../auth/authApi')>()
  return {
    ...original,
    authorizedRequest: vi.fn(async (path: string) => {
      calls.push(path)
      if (!(path in routes)) throw new ApiError(404, 'not found')
      const value = routes[path]
      if (value instanceof Error) throw value
      return value
    }),
  }
})

const { getFileStore, setFileStore, STORAGE_KEY } = await import('./fileStore')
const { useFileItems } = await import('./hooks')
const { createFolder, renameItem } = await import('./actions')

const sales: User = { id: 3, name: '王小明', role: 'employee', department: 'sales' }
const hr: User = { id: 4, name: '李美玲', role: 'employee', department: 'hr' }

function backendItem(name: string) {
  return {
    id: '501',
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
  }
}
const listing = (...items: unknown[]) => ({ can_upload: true, can_create_folder: true, items })
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)))

beforeEach(() => {
  calls.length = 0
  routes = {
    '/api/departments': [
      { id: '1', name: 'hr' },
      { id: '3', name: 'sales' },
    ],
    '/api/files?area=department&department_id=3': listing(),
    '/api/files?area=department&department_id=1': listing(),
  }
  localStorage.clear()
  setFileStore(null)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  setFileStore(null)
  document.body.innerHTML = ''
})

/** 以指定登入者渲染一個只讀 useFileItems() 的元件，回傳每次渲染看到的清單 */
function renderItems(user: User) {
  const seen: (readonly FileItem[])[] = []
  function Probe() {
    seen.push(useFileItems())
    return null
  }
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const render = (who: User) =>
    act(() =>
      root.render(
        <CurrentUserContext.Provider value={{ currentUser: who, setCurrentUserId: () => {} }}>
          <Probe />
        </CurrentUserContext.Provider>,
      ),
    )
  return { seen, render: () => render(user), switchTo: render }
}

describe('示範模式', () => {
  // spectra-scenario: file-backend / Demo mode sends no request
  it('沒有設定後端網址時不送任何請求，資料存在瀏覽器', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '')
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    const store = getFileStore()
    await store.ready
    const created = await createFolder({ type: 'personal', ownerId: 1 }, null, '新資料夾', 1)
    expect(created.ok).toBe(true)
    const renamed = await renameItem(created.ok ? created.value.id : '', '改名後', 1)
    expect(renamed.ok).toBe(true)
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(calls).toEqual([])
    expect(localStorage.getItem(STORAGE_KEY)).toContain('改名後')
  })
})

describe('後端模式', () => {
  // spectra-scenario: file-backend / Backend mode ignores demo data
  it('不顯示瀏覽器裡的示範資料', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        items: [{ id: 'demo-1', kind: 'file', area: { type: 'personal', ownerId: 3 }, name: '示範', ext: '.pdf' }],
      }),
    )
    routes['/api/files?area=personal'] = listing()
    const view = renderItems(sales)
    await view.render()
    await settle()
    expect(calls).toContain('/api/files?area=personal')
    expect(view.seen[view.seen.length - 1]).toEqual([])
  })

  // spectra-scenario: file-browsing / Backend mode does not touch browser storage
  it('不讀寫 eip.files.v1，顯示後端回傳的項目', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    localStorage.setItem(STORAGE_KEY, 'not json')
    routes['/api/files?area=personal'] = listing(backendItem('後端的報告'))
    const view = renderItems(sales)
    await view.render()
    await settle()
    expect(localStorage.getItem(STORAGE_KEY)).toBe('not json')
    expect(view.seen[view.seen.length - 1].map((item) => item.name)).toEqual(['後端的報告'])
  })

  it('換人後第一次渲染不顯示前一位的資料', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    routes['/api/files?area=personal'] = listing(backendItem('王小明的報告'))
    const view = renderItems(sales)
    await view.render()
    await settle()
    expect(view.seen[view.seen.length - 1]).toHaveLength(1)

    routes['/api/files?area=personal'] = listing()
    const before = view.seen.length
    await view.switchTo(hr)
    // 換人後的每一次渲染都看不到王小明的檔案
    expect(view.seen.slice(before).every((items) => items.every((item) => item.name !== '王小明的報告'))).toBe(true)
  })

  it('分頁重新顯示時重新讀取', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    routes['/api/files?area=personal'] = listing()
    const view = renderItems(sales)
    await view.render()
    await settle()
    calls.length = 0
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    await settle()
    expect(calls).toContain('/api/files?area=personal')
  })
})
