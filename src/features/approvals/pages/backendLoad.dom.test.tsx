// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** 王小明（員工）以後端模式登入 */
const user = { id: 9, name: '王小明', role: 'employee', department: 'sales' } as const

const fetchMock = vi.fn<typeof fetch>()
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

const draftDto = {
  id: '12',
  revision: 1,
  number: null,
  form_type: 'purchase',
  subject: '後端的草稿',
  description: '說明',
  status: 'draft',
  applicant_id: '9',
  applicant_name: '王小明',
  current_stage_index: null,
  stages: [],
  attachments: [],
  history: [],
  can_review: false,
  submitted_at: null,
  finished_at: null,
  created_at: '2026-12-29T01:00:00.000Z',
  updated_at: '2026-12-29T01:00:00.000Z',
}

/** 後端：清單、單筆的回應由各案例決定；其他模組的請求一律回空清單 */
let approvals: (url: string) => Promise<Response>

let root: Root
let container: HTMLElement

beforeEach(() => {
  vi.resetModules()
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  vi.stubGlobal('fetch', fetchMock)
  localStorage.clear()
  // 已開的頁籤記在 sessionStorage，上一個案例開過的頁籤不能留到這個案例
  sessionStorage.clear()
  fetchMock.mockImplementation(async (input) => {
    const url = String(input)
    if (url.includes('/api/approvals')) return approvals(url)
    return json(200, { message: 'ok', data: [] })
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  fetchMock.mockReset()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

async function settle() {
  for (let index = 0; index < 8; index++) await act(async () => new Promise((resolve) => setTimeout(resolve, 0)))
}

/** 重新載入模組後（後端模式的單例重新建立），以王小明身分開啟指定路徑 */
async function open(path: string) {
  const { writeApiSession } = await import('../../../auth/apiSession')
  writeApiSession({ token: 'tok', expiresAt: Date.now() + 60_000, user })
  const { createMemoryRouter, RouterProvider } = await import('react-router')
  const { CurrentUserContext } = await import('../../../auth/currentUserContext')
  const { AppLayout } = await import('../../../layouts/AppLayout')
  const { featureModule } = await import('../module')
  const { withModuleProviders } = await import('../test/moduleProviders')
  const router = createMemoryRouter(
    [{ path: '/', element: <AppLayout />, children: [{ path: 'approvals', ...featureModule.routes['/approvals'] }] }],
    { initialEntries: [path] },
  )
  await act(async () =>
    root.render(
      <CurrentUserContext.Provider value={{ currentUser: user, setCurrentUserId: () => {} }}>
        {withModuleProviders(<RouterProvider router={router} />)}
      </CurrentUserContext.Provider>,
    ),
  )
}

const main = () => container.querySelector('main')!
const visibleMain = () => [...main().querySelectorAll('[data-tab]')].find((tab) => !(tab as HTMLElement).hidden) ?? main()

async function clickButton(text: string) {
  const button = [...visibleMain().querySelectorAll('button')].find((element) => element.textContent?.trim() === text)
  if (!button) throw new Error(`找不到「${text}」`)
  await act(async () => button.click())
  await settle()
}

describe('Loading approval lists from the backend: page states', () => {
  it('shows a loading status while the first load is in progress', async () => {
    approvals = () => new Promise(() => {})
    await open('/approvals/mine')
    await settle()
    expect(main().querySelector('[role="status"]')?.textContent).toContain('載入中')
  })

  it('a failed first load shows the error with 重新載入, and pressing it loads the lists', async () => {
    let fail = true
    approvals = async () => (fail ? json(500, { message: 'Internal server error' }) : json(200, { message: 'ok', data: [draftDto] }))
    await open('/approvals/mine')
    await settle()
    expect(main().querySelector('[role="alert"]')?.textContent).toContain('無法載入簽核資料')

    fail = false
    await clickButton('重新載入')
    expect(main().querySelector('[role="alert"]')).toBeNull()
    expect(visibleMain().textContent).toContain('後端的草稿')
  })

  // spectra-scenario: approval-backend / Opening an unknown request id
  it('opening /approvals/requests/999 that the backend answers with 404 shows the not-found page', async () => {
    approvals = async (url) =>
      url.endsWith('/api/approvals/999') ? json(404, { message: 'Approval request not found' }) : json(200, { message: 'ok', data: [] })
    await open('/approvals/requests/999')
    await settle()
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toContain('https://api.test/api/approvals/999')
    expect(visibleMain().querySelector('h1')?.textContent).toBe('找不到此申請')
  })

  it('a request opened by URL that is not in the lists is loaded by id and shown', async () => {
    approvals = async (url) =>
      url.endsWith('/api/approvals/12') ? json(200, { message: 'ok', data: draftDto }) : json(200, { message: 'ok', data: [] })
    await open('/approvals/requests/12')
    await settle()
    expect(visibleMain().textContent).toContain('後端的草稿')
  })

  it('a request that fails to load by id shows the error with 重新載入, and retrying shows it', async () => {
    let fail = true
    approvals = async (url) => {
      if (!url.endsWith('/api/approvals/12')) return json(200, { message: 'ok', data: [] })
      return fail ? json(500, { message: 'Internal server error' }) : json(200, { message: 'ok', data: draftDto })
    }
    await open('/approvals/requests/12')
    await settle()
    expect(visibleMain().querySelector('[role="alert"]')?.textContent).toContain('無法載入簽核資料')
    fail = false
    await clickButton('重新載入')
    expect(visibleMain().textContent).toContain('後端的草稿')
  })
})
