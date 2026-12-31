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

// 審查（#152 andy 3）：版本衝突後「重新載入」要等最新內文讀到才換掉草稿
describe('版本衝突後重新載入', () => {
  /** 開啟編輯頁、改內文、儲存遇到 409；之後讀內文的回應由 answerBody 決定 */
  async function conflict(answerBody: () => unknown) {
    routes['GET /api/files/40'] = doc('v1.0', { body: '原本的內容' })
    await openEditor()
    await typeBody('我改的內容')
    routes['PUT /api/files/documents/40'] = new ApiError(409, 'stale', 'STALE_DATA')
    routes['GET /api/files?area=personal'] = listing(doc('v1.1'))
    routes['GET /api/files/40'] = answerBody
    await act(async () => button('儲存').click())
    await settle()
    await settle()
    expect(text()).toContain('這份文件已在其他地方儲存了新版本')
  }

  async function saveAgain() {
    routes['PUT /api/files/documents/40'] = doc('v1.2', { body: '別人的內容' })
    calls.length = 0
    await act(async () => button('儲存').click())
    await settle()
    return calls.find((call) => call.key === 'PUT /api/files/documents/40')!
  }

  // spectra-scenario: file-backend / Reloading after a conflict while the new body is still loading
  it('新版內文還在下載時，按重新載入會等它讀到才換掉草稿，之後儲存帶 v1.1', async () => {
    let answer: (value: unknown) => void = () => {}
    await conflict(() => new Promise((resolve) => (answer = resolve)))
    await act(async () => button('重新載入').click())
    await settle()
    expect(button('載入中…').disabled).toBe(true)
    expect(body().value).toBe('我改的內容')

    await act(async () => answer(doc('v1.1', { body: '別人的內容' })))
    await settle()
    await settle()
    expect(body().value).toBe('別人的內容')
    expect((await saveAgain()).body).toMatchObject({ version: 'v1.1' })
  })

  it('讀不到新版內文時保留草稿並提示，再按一次讀到後換成新版', async () => {
    await conflict(() => new ApiError(0, '無法連線'))
    await act(async () => button('重新載入').click())
    await settle()
    expect(text()).toContain('無法載入最新內容，您填寫的內容仍保留')
    expect(body().value).toBe('我改的內容')

    routes['GET /api/files/40'] = doc('v1.1', { body: '別人的內容' })
    await act(async () => button('重新載入').click())
    await settle()
    await settle()
    expect(body().value).toBe('別人的內容')
    expect((await saveAgain()).body).toMatchObject({ version: 'v1.1' })
  })

  const pressEscape = () => act(async () => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))

  // 審查（#152 andy 第二輪 2）：讀最新內文中按 Esc 關掉視窗，晚到的內容會蓋掉關閉後繼續輸入的文字
  it('讀最新內文中按 Esc 不關閉視窗，讀到後才一起換成新版', async () => {
    let answer: (value: unknown) => void = () => {}
    await conflict(() => new Promise((resolve) => (answer = resolve)))
    await act(async () => button('重新載入').click())
    await settle()
    await pressEscape()
    expect(text()).toContain('這份文件已在其他地方儲存了新版本')
    expect(button('載入中…').disabled).toBe(true)
    expect(body().value).toBe('我改的內容')

    await act(async () => answer(doc('v1.1', { body: '別人的內容' })))
    await settle()
    await settle()
    expect(text()).not.toContain('這份文件已在其他地方儲存了新版本')
    expect(body().value).toBe('別人的內容')
    expect((await saveAgain()).body).toMatchObject({ version: 'v1.1' })
  })

  it('還沒按重新載入時，按 Esc 關閉視窗並保留草稿', async () => {
    await conflict(() => doc('v1.1', { body: '別人的內容' }))
    await pressEscape()
    expect(text()).not.toContain('這份文件已在其他地方儲存了新版本')
    expect(body().value).toBe('我改的內容')
  })

  it('讀取失敗後按 Esc 可以關閉視窗，草稿仍在', async () => {
    await conflict(() => new ApiError(0, '無法連線'))
    await act(async () => button('重新載入').click())
    await settle()
    expect(text()).toContain('無法載入最新內容，您填寫的內容仍保留')
    await pressEscape()
    expect(text()).not.toContain('這份文件已在其他地方儲存了新版本')
    expect(body().value).toBe('我改的內容')
  })
})

// 審查（#152 zxc 1）：重新命名不改版本，內文快取的標題不能沿用舊名
describe('讀到內文後才重新命名', () => {
  const titleInput = () => [...document.querySelectorAll('input')].find((input) => input.value.startsWith('週會'))!

  // spectra-scenario: file-backend / Renamed after the body was read
  it('編輯頁的主題名稱換成新名稱，儲存送出新名稱', async () => {
    routes['GET /api/files/40'] = doc('v1.0', { body: '原本的內容' })
    await openEditor()
    expect(titleInput().value).toBe('週會')

    // 在別處改名：版本仍是 v1.0，清單重讀後是新名稱
    routes['GET /api/files?area=personal'] = listing(doc('v1.0', { name: '週會紀錄' }))
    const { getFileStore } = await import('../store/fileStore')
    await act(async () => getFileStore().reload())
    await settle()
    expect(titleInput().value).toBe('週會紀錄')
    // 版本沒變：沒有因為改名重讀內文
    expect(calls.filter((call) => call.key === 'GET /api/files/40')).toHaveLength(1)

    routes['PUT /api/files/documents/40'] = doc('v1.1', { name: '週會紀錄' })
    await act(async () => button('儲存').click())
    await settle()
    expect(calls.find((call) => call.key === 'PUT /api/files/documents/40')!.body).toMatchObject({ title: '週會紀錄' })
  })

  it('預覽、列印、Word 讀內文時標題也是新名稱', async () => {
    const { loadDocContent } = await import('../store/docContent')
    routes['GET /api/files/40'] = doc('v1.0', { body: '' })
    const item = { id: '40', version: 'v1.0', name: '週會', date: '2026-12-30', remote: true } as Parameters<typeof loadDocContent>[0]
    expect((await loadDocContent(item)).title).toBe('週會')
    expect((await loadDocContent({ ...item, name: '週會紀錄' })).title).toBe('週會紀錄')
    expect(calls.filter((call) => call.key === 'GET /api/files/40')).toHaveLength(1)
  })
})

describe('內文超過上限', () => {
  // spectra-scenario: file-backend / Body over the limit
  it('內文超過 20,000 字時顯示在內文下方，不送出', async () => {
    routes['GET /api/files/40'] = doc('v1.0', { body: '原本的內容' })
    await openEditor()
    await typeBody('a'.repeat(20_001))
    calls.length = 0
    await act(async () => button('儲存').click())
    await settle()
    expect(calls.some((call) => call.key.startsWith('PUT'))).toBe(false)
    const field = body().closest('label, div')!.parentElement!
    expect(field.textContent).toContain('內文最多 20,000 字')
  })
})
