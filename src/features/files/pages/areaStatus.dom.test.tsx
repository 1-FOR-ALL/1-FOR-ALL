// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../../auth/currentUserContext'
import { ApiError } from '../../../lib/api/client'
import type { User } from '../../../types'

/** 後端模式的檔案區載入狀態（Loading file areas from the backend） */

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
      if (value instanceof Promise) return value
      if (value instanceof Error) throw value
      return value
    }),
  }
})

const { featureModule } = await import('../module')
const { AppLayout } = await import('../../../layouts/AppLayout')
const { withModuleProviders } = await import('../test/moduleProviders')
const { setFileStore, getFileStore } = await import('../store/fileStore')
const { createFilesTabsStore, setFilesTabsStore } = await import('../tabs/useFilesTabs')
const { createProjectStore, createRemoteProjectStore, setProjectStore } = await import('../../projects/projectStore')
const { createSeedProjects } = await import('../../projects/seed')

const me: User = { id: 9, name: '王小明', role: 'employee', department: 'sales' }

function item(id: string, name: string) {
  return {
    id,
    kind: 'file',
    parent_id: null,
    name,
    ext: '.pdf',
    category: '報告',
    version: 'v1.0',
    date: '2026-12-01',
    size: 10,
    mime_type: 'application/pdf',
    uploader_id: '9',
    uploader_name: '王小明',
    created_at: '2026-12-01T00:00:00Z',
  }
}
const listing = (...items: unknown[]) => ({ can_upload: true, can_create_folder: true, items })

/** 專案清單還是示範專案（id 不是數字，例如 website-refresh），存在記憶體 */
function withDemoProjects() {
  let saved: string | null = null
  setProjectStore(createProjectStore({ available: () => true, read: () => saved, write: (value) => ((saved = value), true) }))
}

/** 後端讀回來的專案：id 是數字，王小明是成員 */
function withBackendProject(id: string) {
  const store = createRemoteProjectStore()
  store.replaceAll([{ ...createSeedProjects()[0], id }], 'ready')
  setProjectStore(store)
}

let root: Root | null = null
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)))
const text = () => document.body.textContent ?? ''
const buttons = (label: string) => [...document.querySelectorAll('button')].filter((candidate) => candidate.textContent?.trim() === label)

async function open(path: string) {
  const router = createMemoryRouter(
    [{ path: '/', element: <AppLayout />, children: [{ path: 'files', ...featureModule.routes['/files'] }] }],
    {
      initialEntries: [path],
    },
  )
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () =>
    root!.render(
      <CurrentUserContext.Provider value={{ currentUser: me, setCurrentUserId: () => {} }}>
        {withModuleProviders(<RouterProvider router={router} />)}
      </CurrentUserContext.Provider>,
    ),
  )
  await settle()
}

beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  calls.length = 0
  routes = {
    '/api/departments': [{ id: '3', name: 'sales' }],
    '/api/files?area=department&department_id=3': listing(),
    '/api/directory': [],
  }
  setFileStore(null)
  setFilesTabsStore(createFilesTabsStore(null))
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.unstubAllEnvs()
  setFileStore(null)
  setProjectStore(undefined)
})

describe('檔案區載入狀態', () => {
  it('讀取中顯示載入中…，不顯示「這裡還沒有檔案」', async () => {
    routes['/api/files?area=personal'] = new Promise(() => {})
    await open('/files')
    expect(text()).toContain('載入中…')
    expect(text()).not.toContain('這裡還沒有檔案')
  })

  it('讀取失敗顯示無法載入檔案資料，按重新載入後顯示項目', async () => {
    routes['/api/files?area=personal'] = new ApiError(0, '無法連線')
    await open('/files')
    expect(text()).toContain('無法載入檔案資料')

    routes['/api/files?area=personal'] = listing(item('1', '季報'))
    await act(async () => buttons('重新載入')[0].click())
    await settle()
    expect(text()).not.toContain('無法載入檔案資料')
    expect(text()).toContain('季報.pdf')
  })

  // spectra-scenario: file-backend / Failed area keeps old items
  it('重讀失敗時保留先前的項目並顯示訊息', async () => {
    routes['/api/files?area=personal'] = listing(item('1', '季報'), item('2', '月報'), item('3', '週報'))
    await open('/files')
    expect(text()).toContain('週報.pdf')

    routes['/api/files?area=personal'] = new ApiError(500, 'boom')
    await act(async () => getFileStore().reload())
    await settle()
    expect(text()).toContain('無法載入檔案資料')
    expect(['季報.pdf', '月報.pdf', '週報.pdf'].every((name) => text().includes(name))).toBe(true)
    calls.length = 0
    await act(async () => buttons('重新載入')[0].click())
    expect(calls).toContain('/api/files?area=personal')
  })

  // spectra-scenario: file-backend / Demo project id
  it('示範專案 id：不送請求，顯示專案尚未連接後端，寫入按鈕停用', async () => {
    withDemoProjects()
    routes['/api/files?area=personal'] = listing()
    await open('/files?area=project&project=website-refresh')
    expect(calls.some((path) => path.includes('project_id=website-refresh'))).toBe(false)
    expect(text()).toContain('專案尚未連接後端')
    for (const label of ['上傳檔案', '新增文件', '新增資料夾']) expect(buttons(label).every((button) => button.disabled)).toBe(true)
    expect(buttons('上傳檔案').length).toBeGreaterThan(0)
  })

  it('專案卡片顯示專案尚未連接後端', async () => {
    withDemoProjects()
    routes['/api/files?area=personal'] = listing()
    await open('/files?area=project')
    expect(text()).toContain('專案尚未連接後端')
    expect(text()).not.toMatch(/\d+ 個檔案/)
  })

  // #134 合併後專案來自後端，id 是數字：檔案區照常讀取，不顯示尚未連接
  it('後端專案（數字 id）：讀取專案檔案區並顯示項目', async () => {
    withBackendProject('17')
    routes['/api/files?area=personal'] = listing()
    routes['/api/files?area=project&project_id=17'] = listing(item('5', '專案計畫書'))
    await open('/files?area=project&project=17')
    expect(calls).toContain('/api/files?area=project&project_id=17')
    expect(text()).not.toContain('專案尚未連接後端')
    expect(text()).toContain('專案計畫書.pdf')
    expect(buttons('上傳檔案').every((button) => !button.disabled)).toBe(true)
  })
})
