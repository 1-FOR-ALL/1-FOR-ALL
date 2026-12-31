// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../../auth/currentUserContext'
import { ApiError } from '../../../lib/api/client'
import type { User } from '../../../types'

/** 後端模式：管理員打開封存專案的「檔案」分頁時讀取這個專案的檔案區（Loading file areas from the backend） */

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
      return routes[path]
    }),
  }
})

const { featureModule: filesModule } = await import('../module')
const { featureModule: projectsModule } = await import('../../projects/module')
const { AppLayout } = await import('../../../layouts/AppLayout')
const { withModuleProviders } = await import('../test/moduleProviders')
const { getApiFileStore, setFileStore } = await import('../store/fileStore')
const { createFilesTabsStore, setFilesTabsStore } = await import('../tabs/useFilesTabs')
const { setProjectStore } = await import('../../projects/projectStore')
const { reloadProjects } = await import('../../projects/sync')
const { RAW_DEPARTMENTS, rawArchived, rawProject } = await import('../../projects/test/fakeBackend')

const admin: User = { id: 1, name: '張雅婷', role: 'admin', department: null }
const ARCHIVED_AREA = '/api/files?area=project&project_id=4'

function file(id: string, name: string) {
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
    confidential: false,
    uploader_id: '8',
    uploader_name: '陳志豪',
    created_at: '2026-12-01T00:00:00Z',
    can_open: false,
    can_edit: false,
    can_dispatch: false,
  }
}
const listing = (...items: unknown[]) => ({ can_upload: false, can_create_folder: false, items })

let root: Root | null = null
let router: ReturnType<typeof createMemoryRouter>
const settle = async (times = 3) => {
  for (let i = 0; i < times; i++) await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
}
const text = () => document.querySelector('main')?.textContent ?? ''

async function open(path: string) {
  router = createMemoryRouter(
    [
      {
        path: '/',
        element: <AppLayout />,
        children: [
          { path: 'files', ...filesModule.routes['/files'] },
          { path: 'projects', ...projectsModule.routes['/projects'] },
        ],
      },
    ],
    { initialEntries: [path] },
  )
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () =>
    root!.render(
      <CurrentUserContext.Provider value={{ currentUser: admin, setCurrentUserId: () => {} }}>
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
    '/api/departments': RAW_DEPARTMENTS,
    '/api/directory': [],
    '/api/projects': [],
    '/api/projects/archived': [rawArchived('4', '檔案區測試', { my_role: null })],
    '/api/files?area=personal': listing(),
    [ARCHIVED_AREA]: listing(file('17', '結案報告')),
  }
  for (const { id } of RAW_DEPARTMENTS) routes[`/api/files?area=department&department_id=${id}`] = listing()
  setProjectStore(undefined)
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

describe('Files tab of an archived project', () => {
  // spectra-scenario: file-backend / Files tab of an archived project
  it('讀取封存專案的檔案區並顯示項目，不會一直停在載入中', async () => {
    await open('/projects/4/files')
    expect(calls).toContain(ARCHIVED_AREA)
    expect(text()).toContain('結案報告.pdf')
    expect(text()).not.toContain('載入中…')
  })

  // spectra-scenario: file-backend / Administrator who is not a project member
  it('未封存專案的「檔案」分頁列選單：後端不允許的操作停用，原因是只有專案成員可以使用', async () => {
    routes['/api/projects'] = [rawProject('4', '檔案區測試')]
    routes['/api/projects/archived'] = []
    await open('/projects/4/files')
    await act(async () => (document.querySelector('[aria-label="結案報告.pdf 的操作"]') as HTMLElement).click())
    const items = new Map(
      [...document.querySelectorAll<HTMLButtonElement>('[role="menu"] > li > [role="menuitem"]')].map((item) => [
        item.textContent!.replace(/›$/, '').trim(),
        item.disabled ? item.title : null,
      ]),
    )
    for (const name of ['預覽', '下載', '複製']) expect(items.get(name)).toBe('只有專案成員可以使用這個專案的檔案')
    const before = calls.length
    for (const name of ['預覽', '下載']) {
      const item = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find((el) => el.textContent?.trim() === name)
      await act(async () => item?.click())
    }
    expect(calls.slice(before).filter((call) => call.includes('/download') || call.includes('/preview'))).toEqual([])
  })

  it('進入檔案管理（專案清單更新）後，封存專案的檔案區仍保留', async () => {
    await open('/projects/4/files')
    await act(() => router.navigate('/files'))
    await settle()
    const api = getApiFileStore()!
    expect(api.areaStatus({ type: 'project', projectId: '4' })).toBe('ready')
    expect(api.getSnapshot().some((item) => item.id === '17')).toBe(true)
  })

  it('「檔案」分頁開著時專案被封存：專案清單重讀後仍讀取並顯示，不會停在載入中', async () => {
    routes['/api/projects'] = [rawProject('4', '檔案區測試')]
    routes['/api/projects/archived'] = []
    await open('/projects/4/files')
    expect(text()).toContain('結案報告.pdf')
    // 另一位管理員封存了專案 4：下一次讀專案清單時它移到已封存清單
    routes['/api/projects'] = []
    routes['/api/projects/archived'] = [rawArchived('4', '檔案區測試', { my_role: null })]
    await act(() => reloadProjects())
    await settle()
    expect(text()).toContain('結案報告.pdf')
    expect(text()).not.toContain('載入中…')
  })

  it('第一次讀取還沒回來時專案被封存：自動補讀一次，舊回應晚到也不會蓋掉，不會停在載入中', async () => {
    routes['/api/projects'] = [rawProject('4', '檔案區測試')]
    routes['/api/projects/archived'] = []
    let releaseFirst!: (value: unknown) => void
    routes[ARCHIVED_AREA] = new Promise((resolve) => (releaseFirst = resolve))
    await open('/projects/4/files')
    expect(calls.filter((call) => call === ARCHIVED_AREA)).toHaveLength(1)
    expect(text()).toContain('載入中…')

    // 另一位管理員封存了專案 4；第一次 GET 還沒回來
    routes['/api/projects'] = []
    routes['/api/projects/archived'] = [rawArchived('4', '檔案區測試', { my_role: null })]
    routes[ARCHIVED_AREA] = listing(file('18', '封存後'))
    await act(() => reloadProjects())
    await settle()
    expect(calls.filter((call) => call === ARCHIVED_AREA)).toHaveLength(2)
    expect(text()).toContain('封存後.pdf')

    // 第一次的回應最後才到：已被丟棄
    await act(async () => releaseFirst(listing(file('17', '封存前'))))
    await settle()
    expect(getApiFileStore()!.areaStatus({ type: 'project', projectId: '4' })).toBe('ready')
    expect(text()).toContain('封存後.pdf')
    expect(text()).not.toContain('封存前.pdf')
    expect(text()).not.toContain('載入中…')
    expect(calls.filter((call) => call === ARCHIVED_AREA)).toHaveLength(2)
  })

  it('不在檔案頁時被加入的專案：之後被封存，進檔案管理時移除它的檔案區', async () => {
    routes['/api/projects'] = [rawProject('4', '檔案區測試')]
    routes['/api/projects/archived'] = []
    routes['/api/files?area=project&project_id=5'] = listing(file('25', '新專案企劃'))
    await open('/projects/4/files')
    // 在專案清單頁（不讀檔案）時被加入專案 5，之後才進檔案管理：卡片比頁面更早要求讀取專案 5
    await act(() => router.navigate('/projects'))
    routes['/api/projects'] = [rawProject('4', '檔案區測試'), rawProject('5', '新專案')]
    await act(() => reloadProjects())
    await settle()
    await act(() => router.navigate('/files?area=project'))
    await settle()
    const api = getApiFileStore()!
    expect(api.getSnapshot().some((item) => item.id === '25')).toBe(true)
    // 專案 5 被封存：在檔案管理的專案清單更新後，它的檔案不再出現
    routes['/api/projects'] = [rawProject('4', '檔案區測試')]
    routes['/api/projects/archived'] = [rawArchived('5', '新專案', { my_role: null })]
    await act(() => reloadProjects())
    await settle()
    expect(api.getSnapshot().some((item) => item.id === '25')).toBe(false)
  })

  it('換人後清掉，不再讀取', async () => {
    await open('/projects/4/files')
    const api = getApiFileStore()!
    expect(api.getSnapshot().some((item) => item.id === '17')).toBe(true)
    // 關掉頁面後換人（頁面還開著時會依目前的登入者重新設定）
    act(() => root?.unmount())
    root = null
    await act(async () => api.setViewer({ id: 8, name: '陳志豪', role: 'manager', department: 'sales' }, []))
    await settle()
    calls.length = 0
    await act(async () => api.reload())
    await settle()
    expect(api.getSnapshot().some((item) => item.id === '17')).toBe(false)
    expect(calls).not.toContain(ARCHIVED_AREA)
  })
})
