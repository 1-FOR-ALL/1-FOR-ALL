// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../../auth/currentUserContext'
import { ApiError, type ApiRequestOptions } from '../../../lib/api/client'
import type { User } from '../../../types'

/** 後端模式的文件內文（Document content on demand） */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const calls: { key: string; body?: unknown }[] = []
let routes: Record<string, unknown> = {}

vi.mock('../../../auth/authApi', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../auth/authApi')>()
  return {
    ...original,
    authorizedRequest: vi.fn(async (path: string, options: Omit<ApiRequestOptions, 'token'> = {}) => {
      const key = `${options.method ?? 'GET'} ${path}`
      calls.push({ key, body: options.body })
      if (!(key in routes)) throw new ApiError(404, 'not found')
      const value = typeof routes[key] === 'function' ? (routes[key] as () => unknown)() : routes[key]
      if (value instanceof Error) throw value
      return value
    }),
  }
})

const { featureModule } = await import('../module')
const { AppLayout } = await import('../../../layouts/AppLayout')
const { withModuleProviders } = await import('../test/moduleProviders')
const { setFileStore } = await import('../store/fileStore')
const { resetDocContent } = await import('../store/docContent')
const { createFilesTabsStore, setFilesTabsStore } = await import('../tabs/useFilesTabs')

const me: User = { id: 3, name: '王小明', role: 'employee', department: 'sales' }

function doc(version: string, extra: Record<string, unknown> = {}) {
  return {
    id: '40',
    kind: 'doc',
    area: 'personal',
    department_id: null,
    project_id: null,
    parent_id: null,
    name: '週會',
    ext: '',
    category: '文件',
    version,
    date: '2026-12-30',
    size: 6,
    mime_type: null,
    template: 'meeting',
    confidential: false,
    uploader_id: '3',
    uploader_name: '王小明',
    created_at: '2026-12-30T00:00:00Z',
    updated_at: '2026-12-30T00:00:00Z',
    ...extra,
  }
}
const listing = (...items: unknown[]) => ({ can_upload: true, can_create_folder: true, items })

let root: Root | null = null
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)))
const text = () => document.body.textContent ?? ''
const button = (label: string) => [...document.querySelectorAll('button')].find((candidate) => candidate.textContent === label)!
const body = () => document.querySelector('textarea')!

async function openEditor() {
  const router = createMemoryRouter(
    [{ path: '/', element: <AppLayout />, children: [{ path: 'files', ...featureModule.routes['/files'] }] }],
    { initialEntries: ['/files/documents/40/edit'] },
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
  await settle()
}

async function typeBody(value: string) {
  const input = body()
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  calls.length = 0
  routes = {
    'GET /api/departments': [{ id: '3', name: 'sales' }],
    'GET /api/files?area=department&department_id=3': listing(),
    'GET /api/files?area=personal': listing(doc('v1.0')),
    'GET /api/directory': [],
  }
  setFileStore(null)
  resetDocContent()
  setFilesTabsStore(createFilesTabsStore(null))
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.unstubAllEnvs()
  setFileStore(null)
})

describe('編輯頁讀取內文', () => {
  it('讀到內文後顯示表單；同一版本不重複讀取', async () => {
    routes['GET /api/files/40'] = doc('v1.0', { body: '原本的內容' })
    await openEditor()
    expect(body().value).toBe('原本的內容')
    expect(calls.filter((call) => call.key === 'GET /api/files/40')).toHaveLength(1)
  })

  it('讀取失敗顯示無法載入文件，按重新載入後成功', async () => {
    routes['GET /api/files/40'] = new ApiError(0, '無法連線')
    await openEditor()
    expect(text()).toContain('無法載入文件')
    expect(document.querySelector('textarea')).toBeNull()

    routes['GET /api/files/40'] = doc('v1.0', { body: '原本的內容' })
    await act(async () => button('重新載入').click())
    await settle()
    await settle()
    expect(body().value).toBe('原本的內容')
  })

  // spectra-scenario: file-backend / Someone else saved first
  it('別人先存了新版：顯示版本衝突，表單保留輸入的內容', async () => {
    routes['GET /api/files/40'] = doc('v1.0', { body: '原本的內容' })
    await openEditor()
    await typeBody('我改的內容')

    routes['PUT /api/files/documents/40'] = new ApiError(409, 'stale', 'STALE_DATA')
    // 別人存成 v1.1：重讀清單時拿到新版本
    routes['GET /api/files?area=personal'] = listing(doc('v1.1'))
    routes['GET /api/files/40'] = doc('v1.1', { body: '別人的內容' })
    await act(async () => button('儲存').click())
    await settle()
    await settle()

    const put = calls.find((call) => call.key === 'PUT /api/files/documents/40')!
    expect(put.body).toMatchObject({ body: '我改的內容', version: 'v1.0' })
    expect(text()).toContain('這份文件已在其他地方儲存了新版本')
    await act(async () => button('繼續編輯').click())
    expect(body().value).toBe('我改的內容')
  })
})
