// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const approver = { id: 8, name: '陳志豪', role: 'manager', department: 'sales' } as const
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const ok = (data: unknown) => json(200, { message: 'ok', data })

const reviewing = {
  id: '12',
  revision: 3,
  number: 'SF-20261229-001',
  form_type: 'purchase',
  subject: '採購筆電',
  description: '說明',
  status: 'in_review',
  applicant_id: '9',
  applicant_name: '王小明',
  current_stage_index: 0,
  stages: [{ id: '31', name: '部門主管', approver_id: '8', approver_name: '陳志豪' }],
  attachments: [],
  history: [],
  can_review: true,
  submitted_at: '2026-12-29T02:00:00.000Z',
  finished_at: null,
  created_at: '2026-12-29T01:00:00.000Z',
  updated_at: '2026-12-29T02:00:00.000Z',
}
const approved = {
  ...reviewing,
  revision: 4,
  status: 'approved',
  current_stage_index: null,
  can_review: false,
  finished_at: '2026-12-29T03:00:00.000Z',
}

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.resetModules()
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const settle = async () => {
  for (let index = 0; index < 6; index++) await act(async () => new Promise((resolve) => setTimeout(resolve, 0)))
}

async function mountProbe(seen: Record<string, number>[]) {
  const { writeApiSession } = await import('../../../auth/apiSession')
  writeApiSession({ token: 'tok', expiresAt: Date.now() + 60_000, user: approver })
  const { CurrentUserContext } = await import('../../../auth/currentUserContext')
  const { useApprovalsPendingCount } = await import('./hooks')
  function Probe() {
    seen.push(useApprovalsPendingCount())
    return null
  }
  const container = document.createElement('div')
  const root = createRoot(container)
  await act(async () =>
    root.render(
      <CurrentUserContext.Provider value={{ currentUser: approver, setCurrentUserId: () => {} }}>
        <Probe />
      </CurrentUserContext.Provider>,
    ),
  )
  await settle()
  return root
}

describe('Pending count in backend mode: sidebar dot', () => {
  // spectra-scenario: approval-backend / Count after approving
  it('reports the backend count, and after approving one of 3 the count is reloaded and reports 2', async () => {
    const counts = [3, 2]
    let current: object = reviewing
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/api/approvals/pending-count')) return ok({ count: counts.shift() ?? 2 })
      if (init?.method === 'PUT' && url.endsWith('/review')) {
        current = approved
        return ok(approved)
      }
      if (url.includes('box=pending')) return ok(current === reviewing ? [reviewing] : [])
      if (url.includes('box=reviewed')) return ok(current === approved ? [approved] : [])
      return ok([])
    })
    const seen: Record<string, number>[] = []
    const root = await mountProbe(seen)
    expect(seen.at(-1)).toEqual({ '/approvals': 3 })

    const { getApprovalStore } = await import('./approvalStore')
    const store = getApprovalStore()
    // 簽核頁面開啟時才會讀清單（側欄紅點不讀）；這裡模擬已在待簽核頁
    const { isApiApprovalStore } = await import('./apiApprovalStore')
    if (!isApiApprovalStore(store)) throw new Error('預期後端模式')
    store.setViewer(8)
    await settle()
    const result = await act(async () => store.dispatch('12', { type: 'approve', comment: '' }, 8, '3'))
    expect(result.ok).toBe(true)
    await settle()
    expect(seen.at(-1)).toEqual({ '/approvals': 2 })
    await act(async () => root.unmount())
  })

  it('outside 文件簽核 the sidebar dot only asks for pending-count, not the three lists', async () => {
    fetchMock.mockImplementation(async (input) => (String(input).endsWith('/pending-count') ? ok({ count: 3 }) : ok([])))
    const seen: Record<string, number>[] = []
    const root = await mountProbe(seen)
    expect(seen.at(-1)).toEqual({ '/approvals': 3 })
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(['https://api.test/api/approvals/pending-count'])
    await act(async () => root.unmount())
  })

  it('reports 0 (no dot, not the mock value) when the count cannot be loaded', async () => {
    fetchMock.mockImplementation(async (input) =>
      // 清單裡有 1 筆待簽核；紅點只看後端的數字，讀不到就不顯示
      String(input).endsWith('/pending-count')
        ? json(500, { message: 'Internal server error' })
        : ok(String(input).includes('box=pending') ? [reviewing] : []),
    )
    const seen: Record<string, number>[] = []
    const root = await mountProbe(seen)
    expect(seen.at(-1)).toEqual({ '/approvals': 0 })
    await act(async () => root.unmount())
  })

  // 審查：登出再登入時，簽核資料沒有完整清除
  it('when another user signs in without opening 文件簽核, the previous user’s approval lists are cleared and not read again', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input)
      if (url.endsWith('/pending-count')) return ok({ count: 1 })
      return ok(url.includes('box=pending') ? [reviewing] : [])
    })
    const { writeApiSession } = await import('../../../auth/apiSession')
    writeApiSession({ token: 'tok', expiresAt: Date.now() + 60_000, user: approver })
    const { CurrentUserContext } = await import('../../../auth/currentUserContext')
    const { useApprovalsPendingCount } = await import('./hooks')
    const { getApprovalStore } = await import('./approvalStore')
    const { isApiApprovalStore } = await import('./apiApprovalStore')
    const store = getApprovalStore()
    if (!isApiApprovalStore(store)) throw new Error('預期後端模式')
    // 8 號在待簽核頁讀過清單
    store.setViewer(8)
    await settle()
    expect(store.getSnapshot().map((item) => item.id)).toEqual(['12'])

    function Probe() {
      useApprovalsPendingCount()
      return null
    }
    const other = { id: 9, name: '王小明', role: 'employee', department: 'sales' } as const
    const root = createRoot(document.createElement('div'))
    const render = (user: typeof approver | typeof other) =>
      act(async () =>
        root.render(
          <CurrentUserContext.Provider value={{ currentUser: user, setCurrentUserId: () => {} }}>
            <Probe />
          </CurrentUserContext.Provider>,
        ),
      )
    await render(approver)
    await settle()
    expect(store.getSnapshot().map((item) => item.id)).toEqual(['12'])

    fetchMock.mockClear()
    // 9 號登入、停在其他模組
    await render(other)
    await settle()
    expect(store.getSnapshot()).toEqual([])
    expect(store.getViewer()).toBeNull()
    // 分頁重新顯示時的重新讀取不會用 9 號的憑證讀進標成 8 號的清單
    await act(async () => store.reload())
    expect(fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.includes('box='))).toEqual([])
    await act(async () => root.unmount())
  })
})
