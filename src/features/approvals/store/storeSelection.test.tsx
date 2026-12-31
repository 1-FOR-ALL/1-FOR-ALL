// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn<typeof fetch>()
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })

/** 每個案例重新載入模組，getApprovalStore 的單例依當時的環境變數建立 */
async function freshModules() {
  vi.resetModules()
  const store = await import('./approvalStore')
  const session = await import('../../../auth/apiSession')
  return { ...store, ...session }
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  localStorage.clear()
})

afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('Backend mode selection', () => {
  // spectra-scenario: approval-backend / Demo mode sends no request
  it('without VITE_API_BASE_URL, approving a demo request sends no request and is applied locally', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '')
    const { getApprovalStore, requestVersion } = await freshModules()
    const store = getApprovalStore()
    await store.ready
    // demo-01：王小明的申請，第一關是陳志豪（8）
    const demo = store.getSnapshot().find((item) => item.id === 'demo-01')!
    const result = await store.dispatch('demo-01', { type: 'approve', comment: '' }, 8, requestVersion(demo))
    expect(result.ok).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  // spectra-scenario: approval-backend / Backend mode ignores demo data
  it('with VITE_API_BASE_URL, the lists come only from the backend and eip.approvals.v1 is not written', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    localStorage.setItem('eip.approvals.v1', '[]')
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const { getApprovalStore, writeApiSession, isApiApprovalStore } = { ...(await freshModules()), ...(await import('./apiApprovalStore')) }
    writeApiSession({
      token: 'tok',
      expiresAt: Date.now() + 60_000,
      user: { id: 9, name: '王小明', role: 'employee', department: 'sales' },
    })
    setItem.mockClear()
    fetchMock.mockImplementation(async () => json({ message: 'ok', data: [] }))

    const store = getApprovalStore()
    expect(isApiApprovalStore(store)).toBe(true)
    if (!isApiApprovalStore(store)) return
    store.setViewer(9)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(store.getSnapshot()).toEqual([])
    expect(store.getStatus()).toBe('ready')
    expect(fetchMock.mock.calls.map(([url]) => url).sort()).toEqual([
      'https://api.test/api/approvals?box=mine',
      'https://api.test/api/approvals?box=pending',
      'https://api.test/api/approvals?box=reviewed',
    ])
    expect(setItem.mock.calls.filter(([key]) => key === 'eip.approvals.v1')).toEqual([])
    expect(localStorage.getItem('eip.approvals.v1')).toBe('[]')
  })
})

describe('useApprovals in backend mode', () => {
  // spectra-scenario: approval-backend / Switching users clears the previous lists
  it('the first render for a newly signed-in user shows none of the previous user’s requests', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    const { writeApiSession, getApprovalStore } = await freshModules()
    const { act } = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { CurrentUserContext } = await import('../../../auth/currentUserContext')
    const { useApprovals } = await import('./hooks')
    const { isApiApprovalStore } = await import('./apiApprovalStore')
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

    const userA = { id: 5, name: '王小明', role: 'employee', department: 'sales' } as const
    const userB = { id: 6, name: '林美玲', role: 'employee', department: 'sales' } as const
    writeApiSession({ token: 'tok', expiresAt: Date.now() + 60_000, user: userA })
    const dto = {
      id: '1',
      revision: 1,
      number: 'SF-20261229-001',
      form_type: 'purchase',
      subject: 'A 的申請',
      description: '說明',
      status: 'draft',
      applicant_id: '5',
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
    fetchMock.mockImplementation(async (url) => json({ message: 'ok', data: String(url).endsWith('box=mine') ? [dto] : [] }))
    const store = getApprovalStore()
    if (!isApiApprovalStore(store)) throw new Error('預期後端模式')
    store.setViewer(5)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(store.getSnapshot()).toHaveLength(1)

    const seen: number[] = []
    function Probe() {
      seen.push(useApprovals().length)
      return null
    }
    // B 的清單晚一點才回來；第一次 render 時 store 還是 A 的資料
    fetchMock.mockImplementation(() => new Promise(() => {}))
    const container = document.createElement('div')
    const root = createRoot(container)
    await act(async () =>
      root.render(
        <CurrentUserContext.Provider value={{ currentUser: userB, setCurrentUserId: () => {} }}>
          <Probe />
        </CurrentUserContext.Provider>,
      ),
    )
    expect(seen.every((count) => count === 0)).toBe(true)
    await act(async () => root.unmount())
  })
})
