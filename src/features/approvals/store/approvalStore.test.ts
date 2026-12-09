import { afterEach, describe, expect, it } from 'vitest'
import type { ApprovalRequest } from '../domain/types'
import { buildDemoRequests } from '../mocks/demoRequests'
import { createApprovalStore, getBrowserStorage, STORAGE_KEY, type StorageLike } from './approvalStore'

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
  it('loads demo requests when the key is absent and writes them', () => {
    const storage = new MemoryStorage()
    const store = createApprovalStore(storage, seed)
    expect(store.getSnapshot()).toHaveLength(16)
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toHaveLength(16)
  })

  it('corrupt storage falls back to demo data and overwrites the key', () => {
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, '{not json')
    const store = createApprovalStore(storage, seed)
    expect(store.getSnapshot()).toHaveLength(16)
    expect(() => JSON.parse(storage.getItem(STORAGE_KEY)!)).not.toThrow()
  })

  it.each([
    ['a null item', [null]],
    ['an item missing required fields', [{ id: 'x' }]],
    ['an unknown status', [{ ...buildDemoRequests()[0], status: 'pending' }]],
    ['stages that are not an array', [{ ...buildDemoRequests()[0], stages: null }]],
    ['a current stage that does not exist', [{ ...buildDemoRequests()[0], status: 'in_review', currentStageIndex: 99 }]],
    ['a broken history entry', [{ ...buildDemoRequests()[0], history: [null] }]],
    ['one bad item among valid ones', [...buildDemoRequests().slice(0, 3), null]],
  ])('malformed storage (%s) falls back to demo data and overwrites the key', (_case, stored) => {
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, JSON.stringify(stored))
    const store = createApprovalStore(storage, seed)
    expect(store.getSnapshot()).toHaveLength(16)
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toHaveLength(16)
  })

  it('the full demo data set passes the load check', () => {
    const storage = new MemoryStorage()
    const stored = buildDemoRequests().map((request) => ({ ...request, subject: `${request.subject}（已儲存）` }))
    storage.setItem(STORAGE_KEY, JSON.stringify(stored))
    expect(createApprovalStore(storage, seed).getSnapshot()).toEqual(stored)
  })

  it('uses stored data when present', () => {
    const storage = new MemoryStorage()
    const stored: ApprovalRequest[] = buildDemoRequests().slice(0, 2)
    storage.setItem(STORAGE_KEY, JSON.stringify(stored))
    expect(createApprovalStore(storage, seed).getSnapshot()).toHaveLength(2)
  })

  it('data survives reload: dispatch writes back and a new store sees the change', () => {
    const storage = new MemoryStorage()
    const store = createApprovalStore(storage, seed)
    let notified = 0
    store.subscribe(() => notified++)

    // demo-10 等待陳志豪（8）在第 1 關簽核
    const result = store.dispatch('demo-10', { type: 'approve', comment: '' }, 8)
    expect(result).toMatchObject({ ok: true, persisted: true })
    expect(notified).toBe(1)

    const reloaded = createApprovalStore(storage, seed)
    expect(reloaded.getSnapshot().find((request) => request.id === 'demo-10')?.currentStageIndex).toBe(1)
  })

  it('new requests are added first and numbered from the store', () => {
    const store = createApprovalStore(new MemoryStorage(), seed)
    const result = store.dispatch(
      null,
      {
        type: 'submit',
        fields: {
          formType: 'leave',
          subject: '事假 1 天',
          description: '家中有事',
          attachments: [],
          stages: [{ id: 's1', name: '部門主管', approverId: 8 }],
        },
      },
      9,
    )
    expect(result.ok).toBe(true)
    expect(store.getSnapshot()[0].subject).toBe('事假 1 天')
    expect(store.getSnapshot()[0].number).toMatch(/^SF-\d{8}-001$/)
  })

  it('keeps the change in memory and reports persisted=false when writing fails', () => {
    const storage = new MemoryStorage()
    const store = createApprovalStore(storage, seed)
    storage.failWrites = true
    const result = store.dispatch('demo-10', { type: 'approve', comment: '' }, 8)
    expect(result).toMatchObject({ ok: true, persisted: false })
    expect(store.getSnapshot().find((request) => request.id === 'demo-10')?.currentStageIndex).toBe(1)
  })

  it('reports unknown ids and workflow errors without changing data', () => {
    const store = createApprovalStore(new MemoryStorage(), seed)
    const before = store.getSnapshot()
    expect(store.dispatch('nope', { type: 'withdraw' }, 9)).toEqual({ ok: false, error: { message: '找不到此申請' } })
    expect(store.dispatch('demo-10', { type: 'approve', comment: '' }, 5).ok).toBe(false)
    expect(store.getSnapshot()).toBe(before)
  })

  it('reload picks up changes written by another tab', () => {
    const storage = new MemoryStorage()
    const store = createApprovalStore(storage, seed)
    storage.setItem(STORAGE_KEY, JSON.stringify(buildDemoRequests().slice(0, 3)))
    store.reload()
    expect(store.getSnapshot()).toHaveLength(3)
  })
})

describe('design acceptance flow (data layer)', () => {
  it('王小明 creates → 陳志豪 approves → 劉建宏 returns → resubmit → both approve → approved', async () => {
    const { buildDefaultStages } = await import('../domain/defaultChain')
    const { mockUsers } = await import('../../../mocks/users')
    const { pendingFor } = await import('../domain/selectors')
    const wang = mockUsers.find((user) => user.id === 9)!
    const store = createApprovalStore(new MemoryStorage(), seed)
    const fields = {
      formType: 'purchase' as const,
      subject: '筆記型電腦 1 台',
      description: '新人到職',
      attachments: [],
      stages: buildDefaultStages(wang, 'purchase', mockUsers),
    }

    const created = store.dispatch(null, { type: 'submit', fields }, 9)
    if (!created.ok) throw new Error(created.error.message)
    const id = created.request.id
    expect(pendingFor(store.getSnapshot(), 8).some((request) => request.id === id)).toBe(true)

    expect(store.dispatch(id, { type: 'approve', comment: '' }, 8).ok).toBe(true)
    expect(store.dispatch(id, { type: 'return', comment: '請附報價單', notifyApplicant: true }, 5).ok).toBe(true)
    expect(store.dispatch(id, { type: 'resubmit', fields: { ...fields, description: '已附報價單' } }, 9).ok).toBe(true)
    expect(store.dispatch(id, { type: 'approve', comment: '' }, 8).ok).toBe(true)
    const done = store.dispatch(id, { type: 'approve', comment: '' }, 5)

    expect(done).toMatchObject({ ok: true, request: { status: 'approved', currentStageIndex: null } })
    const final = store.getSnapshot().find((request) => request.id === id)!
    expect(final.history.map((entry) => entry.action)).toEqual(['submit', 'approve', 'return', 'resubmit', 'approve', 'approve'])
  })
})

describe('Create and edit request form: save draft', () => {
  it('stores a draft without a number and it appears under the 草稿 filter of my requests', async () => {
    const { filterRequests } = await import('../domain/listFilters')
    const store = createApprovalStore(new MemoryStorage(), seed)
    const result = store.dispatch(
      null,
      {
        type: 'saveDraft',
        fields: { formType: 'leave', subject: '補休半天', description: '', attachments: [], stages: [] },
      },
      9,
    )
    expect(result).toMatchObject({ ok: true, persisted: true, request: { status: 'draft', number: null } })
    const mine = store.getSnapshot().filter((request) => request.applicantId === 9)
    const drafts = filterRequests(mine, { status: 'draft', applicantName: () => '王小明' })
    expect(drafts.map((request) => request.subject)).toContain('補休半天')
  })
})

describe('Blocked browser storage', () => {
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage
  })

  it('returns null instead of throwing when reading localStorage is denied', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('The operation is insecure.', 'SecurityError')
      },
    })
    expect(getBrowserStorage()).toBeNull()
  })

  it('falls back to in-memory demo data when there is no storage', () => {
    const store = createApprovalStore(null, seed)
    expect(store.getSnapshot()).toHaveLength(16)
    expect(store.dispatch('demo-10', { type: 'approve', comment: '' }, 8)).toMatchObject({ ok: true, persisted: false })
  })

  it('falls back to demo data when getItem throws', () => {
    const storage = new MemoryStorage()
    storage.failReads = true
    expect(createApprovalStore(storage, seed).getSnapshot()).toHaveLength(16)
  })
})
