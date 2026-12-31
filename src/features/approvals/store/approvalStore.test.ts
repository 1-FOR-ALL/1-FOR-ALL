import { afterEach, describe, expect, it, vi } from 'vitest'
import { isEditableBy, pendingFor } from '../domain/selectors'
import type { ApprovalRequest } from '../domain/types'
import { messages } from '../domain/workflow'
import { buildDemoRequests } from '../mocks/demoRequests'
import {
  createApprovalStore,
  createMemoryRequestsBackend,
  getBrowserRequestsBackend,
  getBrowserStorage,
  NOT_SAVED_MESSAGE,
  requestVersion,
  STALE_MESSAGE,
  STORAGE_KEY,
  syncAcrossTabs,
  type RequestsBackend,
  type StorageLike,
} from './approvalStore'

class MemoryStorage implements StorageLike {
  data = new Map<string, string>()
  failWrites = false
  failReads = false
  getItem(key: string) {
    if (this.failReads) throw new Error('SecurityError')
    return this.data.get(key) ?? null
  }
  setItem(key: string, value: string) {
    if (this.failWrites) throw new Error('QuotaExceededError')
    this.data.set(key, value)
  }
}

const seed = () => buildDemoRequests()

describe('Local persistence', () => {
  it('loads demo requests when the key is absent and writes them', async () => {
    const storage = new MemoryStorage()
    const store = createApprovalStore(storage, seed, null)
    expect(store.getSnapshot()).toHaveLength(16)
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toHaveLength(16)
  })

  // spectra-scenario: approval-workflow / Corrupt storage falls back to demo data
  it('corrupt storage falls back to demo data and overwrites the key', async () => {
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, '{not json')
    const store = createApprovalStore(storage, seed, null)
    expect(store.getSnapshot()).toHaveLength(16)
    expect(() => JSON.parse(storage.getItem(STORAGE_KEY)!)).not.toThrow()
  })

  // spectra-scenario: approval-workflow / Malformed requests fall back to demo data
  it.each([
    ['a null item', [null]],
    ['an item missing required fields', [{ id: 'x' }]],
    ['an unknown status', [{ ...buildDemoRequests()[0], status: 'pending' }]],
    ['stages that are not an array', [{ ...buildDemoRequests()[0], stages: null }]],
    ['a current stage that does not exist', [{ ...buildDemoRequests()[0], status: 'in_review', currentStageIndex: 99 }]],
    ['a broken history entry', [{ ...buildDemoRequests()[0], history: [null] }]],
    ['an unknown form type', [{ ...buildDemoRequests()[0], formType: 'overtime' }]],
    ['one bad item among valid ones', [...buildDemoRequests().slice(0, 3), null]],
  ])('malformed storage (%s) falls back to demo data and overwrites the key', async (_case, stored) => {
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, JSON.stringify(stored))
    const store = createApprovalStore(storage, seed, null)
    expect(store.getSnapshot()).toHaveLength(16)
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toHaveLength(16)
  })

  it('the full demo data set passes the load check', async () => {
    const storage = new MemoryStorage()
    const stored = buildDemoRequests().map((request) => ({ ...request, subject: `${request.subject}（已儲存）` }))
    storage.setItem(STORAGE_KEY, JSON.stringify(stored))
    expect(createApprovalStore(storage, seed, null).getSnapshot()).toEqual(stored)
  })

  it('uses stored data when present', async () => {
    const storage = new MemoryStorage()
    const stored: ApprovalRequest[] = buildDemoRequests().slice(0, 2)
    storage.setItem(STORAGE_KEY, JSON.stringify(stored))
    expect(createApprovalStore(storage, seed, null).getSnapshot()).toHaveLength(2)
  })

  // spectra-scenario: approval-workflow / Data survives reload
  it('data survives reload: dispatch writes back and a new store sees the change', async () => {
    const storage = new MemoryStorage()
    const store = createApprovalStore(storage, seed, null)
    let notified = 0
    store.subscribe(() => notified++)

    // demo-10 等待陳志豪（8）在第 1 關簽核
    const result = await store.dispatch('demo-10', { type: 'approve', comment: '' }, 8)
    expect(result).toMatchObject({ ok: true, persisted: true })
    expect(notified).toBe(1)

    const reloaded = createApprovalStore(storage, seed, null)
    expect(reloaded.getSnapshot().find((request) => request.id === 'demo-10')?.currentStageIndex).toBe(1)
  })

  it('new requests are added first and numbered from the store', async () => {
    const store = createApprovalStore(new MemoryStorage(), seed, null)
    const result = await store.dispatch(
      null,
      {
        type: 'submit',
        fields: {
          formType: 'seal',
          subject: '合約用印',
          description: '年度合約',
          attachments: [],
          stages: [{ id: 's1', name: '部門主管', approverId: 8 }],
        },
      },
      9,
    )
    expect(result.ok).toBe(true)
    expect(store.getSnapshot()[0].subject).toBe('合約用印')
    expect(store.getSnapshot()[0].number).toMatch(/^SF-\d{8}-001$/)
  })

  // spectra-scenario: approval-workflow / A failed save can be retried
  it('a failed localStorage write leaves the request at its stage so the same action can be retried', async () => {
    const storage = new MemoryStorage()
    const store = createApprovalStore(storage, seed, null)
    storage.failWrites = true
    expect(await store.dispatch('demo-10', { type: 'approve', comment: '' }, 8)).toEqual({
      ok: false,
      error: { message: NOT_SAVED_MESSAGE },
    })
    expect(store.getSnapshot().find((request) => request.id === 'demo-10')?.currentStageIndex).toBe(0)
    storage.failWrites = false
    expect(await store.dispatch('demo-10', { type: 'approve', comment: '' }, 8)).toMatchObject({ ok: true, persisted: true })
    expect(store.getSnapshot().find((request) => request.id === 'demo-10')?.currentStageIndex).toBe(1)
  })

  it('reports unknown ids and workflow errors without changing data', async () => {
    const store = createApprovalStore(new MemoryStorage(), seed, null)
    const before = store.getSnapshot()
    expect(await store.dispatch('nope', { type: 'withdraw' }, 9)).toEqual({ ok: false, error: { message: '找不到此申請' } })
    expect((await store.dispatch('demo-10', { type: 'approve', comment: '' }, 5)).ok).toBe(false)
    expect(store.getSnapshot()).toBe(before)
  })

  it('reload picks up changes written by another tab', async () => {
    const storage = new MemoryStorage()
    const store = createApprovalStore(storage, seed, null)
    storage.setItem(STORAGE_KEY, JSON.stringify(buildDemoRequests().slice(0, 3)))
    await store.reload()
    expect(store.getSnapshot()).toHaveLength(3)
  })
})

describe('design acceptance flow (data layer)', () => {
  it('王小明 creates → 陳志豪 approves → 劉建宏 returns → resubmit → both approve → approved', async () => {
    const { buildDefaultStages } = await import('../domain/defaultChain')
    const { mockUsers } = await import('../../../mocks/users')
    const { pendingFor } = await import('../domain/selectors')
    const wang = mockUsers.find((user) => user.id === 9)!
    const store = createApprovalStore(new MemoryStorage(), seed, null)
    const fields = {
      formType: 'purchase' as const,
      subject: '筆記型電腦 1 台',
      description: '新人到職',
      attachments: [],
      stages: buildDefaultStages(wang, 'purchase', mockUsers),
    }

    const created = await store.dispatch(null, { type: 'submit', fields }, 9)
    if (!created.ok) throw new Error(created.error.message)
    const id = created.request.id
    expect(pendingFor(store.getSnapshot(), 8).some((request) => request.id === id)).toBe(true)

    expect((await store.dispatch(id, { type: 'approve', comment: '' }, 8)).ok).toBe(true)
    expect((await store.dispatch(id, { type: 'return', comment: '請附報價單', notifyApplicant: true }, 5)).ok).toBe(true)
    expect((await store.dispatch(id, { type: 'resubmit', fields: { ...fields, description: '已附報價單' } }, 9)).ok).toBe(true)
    expect((await store.dispatch(id, { type: 'approve', comment: '' }, 8)).ok).toBe(true)
    const done = await store.dispatch(id, { type: 'approve', comment: '' }, 5)

    expect(done).toMatchObject({ ok: true, request: { status: 'approved', currentStageIndex: null } })
    const final = store.getSnapshot().find((request) => request.id === id)!
    expect(final.history.map((entry) => entry.action)).toEqual(['submit', 'approve', 'return', 'resubmit', 'approve', 'approve'])
  })
})

describe('Create and edit request form: save draft', () => {
  it('stores a draft without a number and it appears under the 草稿 filter of my requests', async () => {
    const { filterRequests } = await import('../domain/listFilters')
    const store = createApprovalStore(new MemoryStorage(), seed, null)
    const result = await store.dispatch(
      null,
      {
        type: 'saveDraft',
        fields: { formType: 'seal', subject: '報價單用印', description: '', attachments: [], stages: [] },
      },
      9,
    )
    expect(result).toMatchObject({ ok: true, persisted: true, request: { status: 'draft', number: null } })
    const mine = store.getSnapshot().filter((request) => request.applicantId === 9)
    const drafts = filterRequests(mine, { status: 'draft', applicantName: () => '王小明' })
    expect(drafts.map((request) => request.subject)).toContain('報價單用印')
  })
})

describe('Blocked browser storage', () => {
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage
  })

  it('returns null instead of throwing when reading localStorage is denied', async () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('The operation is insecure.', 'SecurityError')
      },
    })
    expect(getBrowserStorage()).toBeNull()
  })

  it('falls back to in-memory demo data when there is no storage', async () => {
    const store = createApprovalStore(null, seed, null)
    expect(store.getSnapshot()).toHaveLength(16)
    expect(await store.dispatch('demo-10', { type: 'approve', comment: '' }, 8)).toMatchObject({ ok: true, persisted: false })
  })

  it('falls back to demo data when getItem throws', async () => {
    const storage = new MemoryStorage()
    storage.failReads = true
    expect(createApprovalStore(storage, seed, null).getSnapshot()).toHaveLength(16)
  })
})

describe('IndexedDB storage', () => {
  const stageOf = (store: { getSnapshot(): readonly ApprovalRequest[] }, id: string) =>
    store.getSnapshot().find((request) => request.id === id)?.currentStageIndex

  it('first load writes the demo data to IndexedDB, and a new store reads it back', async () => {
    const backend = createMemoryRequestsBackend()
    const store = createApprovalStore(new MemoryStorage(), seed, backend)
    await store.ready
    expect(await store.dispatch('demo-10', { type: 'approve', comment: '' }, 8)).toMatchObject({ ok: true, persisted: true })
    const reopened = createApprovalStore(null, seed, backend)
    await reopened.ready
    expect(stageOf(reopened, 'demo-10')).toBe(1)
  })

  it('data an earlier version saved in localStorage moves into IndexedDB', async () => {
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, JSON.stringify(buildDemoRequests().slice(0, 3)))
    const backend = createMemoryRequestsBackend()
    await createApprovalStore(storage, seed, backend).ready
    const reopened = createApprovalStore(null, seed, backend)
    await reopened.ready
    expect(reopened.getSnapshot()).toHaveLength(3)
  })

  it('IndexedDB wins over a stale localStorage copy and refreshes it', async () => {
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, JSON.stringify(buildDemoRequests().slice(0, 5)))
    const store = createApprovalStore(storage, seed, createMemoryRequestsBackend(buildDemoRequests().slice(0, 2)))
    expect(store.getSnapshot()).toHaveLength(5)
    await store.ready
    expect(store.getSnapshot()).toHaveLength(2)
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toHaveLength(2)
  })

  // andy 的情境：核准存檔失敗後，申請要停在原關卡，主管恢復儲存後在同一頁重試
  it('a failed IndexedDB write leaves the request at its stage so the approver can retry', async () => {
    const backend = createMemoryRequestsBackend()
    const store = createApprovalStore(new MemoryStorage(), seed, backend)
    await store.ready
    backend.failWrites = true
    expect(await store.dispatch('demo-10', { type: 'approve', comment: '同意' }, 8)).toEqual({
      ok: false,
      error: { message: NOT_SAVED_MESSAGE },
    })
    expect(stageOf(store, 'demo-10')).toBe(0)
    backend.failWrites = false
    expect(await store.dispatch('demo-10', { type: 'approve', comment: '同意' }, 8)).toMatchObject({ ok: true, persisted: true })
    expect(stageOf(store, 'demo-10')).toBe(1)
    const reopened = createApprovalStore(null, seed, backend)
    await reopened.ready
    expect(stageOf(reopened, 'demo-10')).toBe(1)
  })

  it('an IndexedDB that cannot be opened falls back to localStorage', async () => {
    const broken: RequestsBackend = { update: () => Promise.reject(new DOMException('The operation is insecure.', 'SecurityError')) }
    const storage = new MemoryStorage()
    const store = createApprovalStore(storage, seed, broken)
    await store.ready
    expect(await store.dispatch('demo-10', { type: 'approve', comment: '' }, 8)).toMatchObject({ ok: true, persisted: true })
    expect(
      createApprovalStore(storage, seed, null)
        .getSnapshot()
        .find((request) => request.id === 'demo-10')?.currentStageIndex,
    ).toBe(1)
  })

  it('workflow errors write nothing', async () => {
    const backend = createMemoryRequestsBackend()
    const store = createApprovalStore(new MemoryStorage(), seed, backend)
    await store.ready
    const before = store.getSnapshot()
    expect((await store.dispatch('demo-10', { type: 'approve', comment: '' }, 5)).ok).toBe(false)
    expect(await store.dispatch('nope', { type: 'withdraw' }, 9)).toEqual({ ok: false, error: { message: '找不到此申請' } })
    expect(store.getSnapshot()).toBe(before)
  })

  it('returns null instead of throwing when IndexedDB is denied', () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      get() {
        throw new DOMException('The operation is insecure.', 'SecurityError')
      },
    })
    try {
      expect(getBrowserRequestsBackend()).toBeNull()
    } finally {
      delete (globalThis as { indexedDB?: unknown }).indexedDB
    }
  })
})

// ke92199 的情境：請假移到出缺勤模組前存的請假申請，和其他簽核單存在一起，重開後不能被示範資料蓋掉
describe('Leave requests saved before 請假 moved to the attendance module', () => {
  const awaitingLeave = { ...buildDemoRequests().find((request) => request.id === 'demo-10')!, id: 'old-leave', formType: 'leave' }
  const purchase = buildDemoRequests().find((request) => request.id === 'demo-01')!
  const saved = [awaitingLeave, purchase] as ApprovalRequest[]

  // spectra-scenario: approval-workflow / Earlier leave requests are kept
  it('are kept together with the other requests in localStorage', () => {
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, JSON.stringify(saved))
    const store = createApprovalStore(storage, seed, null)
    expect(store.getSnapshot().map((request) => request.id)).toEqual(['old-leave', 'demo-01'])
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toHaveLength(2)
  })

  it('are kept together with the other requests in IndexedDB', async () => {
    const backend = createMemoryRequestsBackend(saved)
    await createApprovalStore(new MemoryStorage(), seed, backend).ready
    const reopened = createApprovalStore(null, seed, backend)
    await reopened.ready
    expect(reopened.getSnapshot().map((request) => request.id)).toEqual(['old-leave', 'demo-01'])
  })

  it('are read-only: not awaiting anyone, not editable, and every action is refused', async () => {
    const backend = createMemoryRequestsBackend(saved)
    const store = createApprovalStore(new MemoryStorage(), seed, backend)
    await store.ready
    const leave = store.getSnapshot()[0]
    expect(pendingFor(store.getSnapshot(), 8).map((request) => request.id)).not.toContain('old-leave')
    expect(isEditableBy({ ...leave, status: 'returned' }, leave.applicantId)).toBe(false)
    expect(await store.dispatch('old-leave', { type: 'approve', comment: '' }, 8)).toEqual({
      ok: false,
      error: { message: messages.legacyReadOnly },
    })
    expect(await store.dispatch('old-leave', { type: 'withdraw' }, leave.applicantId)).toMatchObject({ ok: false })
    // 其他簽核單照常可以操作
    expect(await store.dispatch('demo-01', { type: 'withdraw' }, purchase.applicantId)).toMatchObject({ ok: true, persisted: true })
  })
})

describe('Approvals from several browser tabs', () => {
  // andy 的情境：兩個分頁共用同一份儲存，各核准一筆不同的申請，兩筆核准都要留下
  // spectra-scenario: approval-workflow / Two tabs approve different requests
  it('two tabs approving different requests both keep their approval', async () => {
    const backend = createMemoryRequestsBackend()
    const tabA = createApprovalStore(new MemoryStorage(), seed, backend)
    const tabB = createApprovalStore(new MemoryStorage(), seed, backend)
    await Promise.all([tabA.ready, tabB.ready])

    // B 還沒收到 A 的變更就核准
    expect(await tabA.dispatch('demo-10', { type: 'approve', comment: '' }, 8)).toMatchObject({ ok: true, persisted: true })
    expect(await tabB.dispatch('demo-11', { type: 'approve', comment: '' }, 8)).toMatchObject({ ok: true, persisted: true })

    const reopened = createApprovalStore(null, seed, backend)
    await reopened.ready
    const approvals = (id: string) =>
      reopened
        .getSnapshot()
        .find((request) => request.id === id)
        ?.history.filter((entry) => entry.action === 'approve').length
    expect(approvals('demo-10')).toBe(1)
    expect(approvals('demo-11')).toBe(1)
    expect(reopened.getSnapshot().find((request) => request.id === 'demo-11')?.status).toBe('approved')
    // 後寫入的分頁畫面也看得到另一個分頁的核准
    expect(tabB.getSnapshot().find((request) => request.id === 'demo-10')?.currentStageIndex).toBe(1)
  })

  it('two tabs approving at the same moment both keep their approval', async () => {
    const backend = createMemoryRequestsBackend()
    const tabA = createApprovalStore(new MemoryStorage(), seed, backend)
    const tabB = createApprovalStore(new MemoryStorage(), seed, backend)
    const [a, b] = await Promise.all([
      tabA.dispatch('demo-10', { type: 'approve', comment: '' }, 8),
      tabB.dispatch('demo-11', { type: 'approve', comment: '' }, 8),
    ])
    expect(a.ok && b.ok).toBe(true)
    const reopened = createApprovalStore(null, seed, backend)
    await reopened.ready
    const approvals = (id: string) =>
      reopened
        .getSnapshot()
        .find((request) => request.id === id)
        ?.history.filter((entry) => entry.action === 'approve').length
    expect([approvals('demo-10'), approvals('demo-11')]).toEqual([1, 1])
  })

  it('the second tab cannot approve a stage the first tab already approved', async () => {
    const backend = createMemoryRequestsBackend()
    const tabA = createApprovalStore(new MemoryStorage(), seed, backend)
    const tabB = createApprovalStore(new MemoryStorage(), seed, backend)
    await Promise.all([tabA.ready, tabB.ready])
    expect((await tabA.dispatch('demo-10', { type: 'approve', comment: '' }, 8)).ok).toBe(true)
    expect((await tabB.dispatch('demo-10', { type: 'approve', comment: '' }, 8)).ok).toBe(false)
  })
})

describe('Telling other tabs about a save', () => {
  const noWindow = { addEventListener() {}, removeEventListener() {} }

  // localStorage 額度用完，副本寫不進去，也就沒有 storage 事件；已開啟的分頁仍要更新
  it('an open tab picks up an approval through BroadcastChannel even when localStorage is full', async () => {
    const full = new MemoryStorage()
    const backend = createMemoryRequestsBackend()
    const name = 'eip-approvals-test-' + Math.random()
    const senderChannel = new BroadcastChannel(name)
    const receiverChannel = new BroadcastChannel(name)
    const sender = createApprovalStore(full, seed, backend, () => senderChannel.postMessage('saved'))
    const receiver = createApprovalStore(full, seed, backend)
    const stop = syncAcrossTabs(receiver, noWindow, receiverChannel)
    await Promise.all([sender.ready, receiver.ready])
    full.failWrites = true
    try {
      expect(await sender.dispatch('demo-10', { type: 'approve', comment: '' }, 8)).toMatchObject({ ok: true, persisted: true })
      await vi.waitFor(() => expect(receiver.getSnapshot().find((request) => request.id === 'demo-10')?.currentStageIndex).toBe(1))
    } finally {
      stop()
      senderChannel.close()
      receiverChannel.close()
    }
  })

  it('announces only actions that were saved', async () => {
    const backend = createMemoryRequestsBackend()
    const onSaved = vi.fn()
    const store = createApprovalStore(new MemoryStorage(), seed, backend, onSaved)
    await store.ready
    await store.dispatch('demo-10', { type: 'approve', comment: '' }, 5)
    expect(onSaved).not.toHaveBeenCalled()
    backend.failWrites = true
    await store.dispatch('demo-10', { type: 'approve', comment: '' }, 8)
    expect(onSaved).not.toHaveBeenCalled()
    backend.failWrites = false
    await store.dispatch('demo-11', { type: 'approve', comment: '' }, 8)
    expect(onSaved).toHaveBeenCalledTimes(1)
  })
})

describe('An action from a tab that shows an older version of the request', () => {
  // andy 的情境一：同一位主管負責連續兩關，兩個分頁都停在第一關
  const sameApproverTwice = () =>
    buildDemoRequests().map((request) =>
      request.id === 'demo-10' ? { ...request, stages: request.stages.map((stage) => ({ ...stage, approverId: 8 })) } : request,
    )
  const find = (store: { getSnapshot(): readonly ApprovalRequest[] }, id: string) =>
    store.getSnapshot().find((request) => request.id === id)!
  const actions = (request: ApprovalRequest) => request.history.map((entry) => entry.action)

  // spectra-scenario: approval-workflow / A tab showing an older version cannot act on a later stage
  it('two tabs on the first stage: the second 核准 is refused instead of approving the next stage', async () => {
    const backend = createMemoryRequestsBackend()
    const tabA = createApprovalStore(new MemoryStorage(), sameApproverTwice, backend)
    const tabB = createApprovalStore(new MemoryStorage(), sameApproverTwice, backend)
    await Promise.all([tabA.ready, tabB.ready])
    const seen = requestVersion(find(tabB, 'demo-10'))

    expect(await tabA.dispatch('demo-10', { type: 'approve', comment: '' }, 8, requestVersion(find(tabA, 'demo-10')))).toMatchObject({
      ok: true,
    })
    const stale = await tabB.dispatch('demo-10', { type: 'approve', comment: '' }, 8, seen)
    expect(stale).toMatchObject({ ok: false, error: { message: STALE_MESSAGE }, latest: { currentStageIndex: 1 } })
    // 被擋下的分頁畫面換成最新內容：已在第二關
    expect(find(tabB, 'demo-10').currentStageIndex).toBe(1)

    const reopened = createApprovalStore(null, sameApproverTwice, backend)
    await reopened.ready
    expect(find(reopened, 'demo-10')).toMatchObject({ status: 'in_review', currentStageIndex: 1 })

    // 主管看過最新內容後再按一次，才核准第二關
    if (stale.ok || !stale.latest) throw new Error('expected a stale result')
    expect(await tabB.dispatch('demo-10', { type: 'approve', comment: '' }, 8, requestVersion(stale.latest))).toMatchObject({
      ok: true,
      request: { status: 'approved' },
    })
  })

  // spectra-scenario: approval-workflow / An open reject dialog cannot reject a resubmitted request
  it('a reject dialog left open cannot reject the version the applicant resubmitted', async () => {
    const backend = createMemoryRequestsBackend()
    const reviewer = createApprovalStore(new MemoryStorage(), seed, backend)
    const otherTab = createApprovalStore(new MemoryStorage(), seed, backend)
    await Promise.all([reviewer.ready, otherTab.ready])
    const seen = requestVersion(find(reviewer, 'demo-10'))
    const original = find(reviewer, 'demo-10')

    expect((await otherTab.dispatch('demo-10', { type: 'return', comment: '請補報價單', notifyApplicant: true }, 8)).ok).toBe(true)
    const fields = {
      formType: 'purchase' as const,
      subject: original.subject,
      description: '已補報價單',
      attachments: original.attachments,
      stages: original.stages,
    }
    expect((await otherTab.dispatch('demo-10', { type: 'resubmit', fields }, 10)).ok).toBe(true)

    const stale = await reviewer.dispatch('demo-10', { type: 'reject', comment: '舊理由', notifyApplicant: true }, 8, seen)
    expect(stale).toMatchObject({ ok: false, error: { message: STALE_MESSAGE } })
    const reopened = createApprovalStore(null, seed, backend)
    await reopened.ready
    expect(find(reopened, 'demo-10')).toMatchObject({ status: 'in_review', currentStageIndex: 0, description: '已補報價單' })
    expect(actions(find(reopened, 'demo-10'))).not.toContain('reject')
  })

  it('the same check applies when only localStorage is available', async () => {
    const shared = new MemoryStorage()
    const tabA = createApprovalStore(shared, sameApproverTwice, null)
    const tabB = createApprovalStore(shared, sameApproverTwice, null)
    const seen = requestVersion(find(tabB, 'demo-10'))
    expect((await tabA.dispatch('demo-10', { type: 'approve', comment: '' }, 8, seen)).ok).toBe(true)
    expect(await tabB.dispatch('demo-10', { type: 'approve', comment: '' }, 8, seen)).toMatchObject({
      ok: false,
      error: { message: STALE_MESSAGE },
    })
    expect(find(createApprovalStore(shared, seed, null), 'demo-10').currentStageIndex).toBe(1)
  })

  it('the version the tab saw is still current: the action goes through and a failed save can be retried', async () => {
    const backend = createMemoryRequestsBackend()
    const store = createApprovalStore(new MemoryStorage(), seed, backend)
    await store.ready
    const seen = requestVersion(find(store, 'demo-10'))
    backend.failWrites = true
    expect(await store.dispatch('demo-10', { type: 'approve', comment: '' }, 8, seen)).toMatchObject({
      ok: false,
      error: { message: NOT_SAVED_MESSAGE },
    })
    backend.failWrites = false
    expect(await store.dispatch('demo-10', { type: 'approve', comment: '' }, 8, seen)).toMatchObject({ ok: true, persisted: true })
  })
})

describe('Tabs that can only use localStorage', () => {
  // andy 的情境二：IndexedDB 無法使用時，兩個分頁各核准不同的申請，兩筆核准都要留下
  it('two tabs approving different requests both keep their approval', async () => {
    const shared = new MemoryStorage()
    const tabA = createApprovalStore(shared, seed, null)
    const tabB = createApprovalStore(shared, seed, null)

    expect(await tabA.dispatch('demo-10', { type: 'approve', comment: '' }, 8)).toMatchObject({ ok: true, persisted: true })
    // B 的記憶體還是舊清單，存檔時要先讀最新的 localStorage
    expect(await tabB.dispatch('demo-11', { type: 'approve', comment: '' }, 8)).toMatchObject({ ok: true, persisted: true })

    const reopened = createApprovalStore(shared, seed, null)
    const status = (id: string) => reopened.getSnapshot().find((request) => request.id === id)
    expect(status('demo-10')?.currentStageIndex).toBe(1)
    expect(status('demo-11')?.status).toBe('approved')
    // B 的畫面也看得到 A 的核准
    expect(tabB.getSnapshot().find((request) => request.id === 'demo-10')?.currentStageIndex).toBe(1)
  })

  it('reads, applies and writes inside the cross-tab lock', async () => {
    const shared = new MemoryStorage()
    const order: string[] = []
    const lock = async <T>(task: () => Promise<T>) => {
      order.push('lock')
      const result = await task()
      order.push('unlock')
      return result
    }
    const store = createApprovalStore(shared, seed, null, () => order.push('saved'), lock)
    shared.setItem = ((original) => (key: string, value: string) => {
      order.push('write')
      original(key, value)
    })(shared.setItem.bind(shared))
    expect((await store.dispatch('demo-10', { type: 'approve', comment: '' }, 8)).ok).toBe(true)
    expect(order).toEqual(['lock', 'write', 'unlock', 'saved'])
  })

  it('a lock that fails leaves the request unchanged', async () => {
    const store = createApprovalStore(
      new MemoryStorage(),
      seed,
      null,
      () => {},
      () => Promise.reject(new Error('lock')),
    )
    expect(await store.dispatch('demo-10', { type: 'approve', comment: '' }, 8)).toMatchObject({
      ok: false,
      error: { message: NOT_SAVED_MESSAGE },
    })
    expect(store.getSnapshot().find((request) => request.id === 'demo-10')?.currentStageIndex).toBe(0)
  })
})
