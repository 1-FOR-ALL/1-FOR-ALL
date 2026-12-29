import { describe, expect, it, vi } from 'vitest'
import type { ConvertedRequest } from '../api/approvalDto'
import type { Box } from '../api/approvalsApi'
import { ApiError } from '../../../lib/api/client'
import type { ApprovalRequest } from '../domain/types'
import { createApiApprovalStore, reloadWhenVisible, type ApprovalsApi } from './apiApprovalStore'
import { nameOf } from './personNames'

function request(id: string, overrides: Partial<ApprovalRequest> = {}): ConvertedRequest {
  return {
    request: {
      id,
      revision: 1,
      number: `SF-20261229-${id.padStart(3, '0')}`,
      applicantId: 5,
      formType: 'purchase',
      subject: `申請 ${id}`,
      description: '說明',
      attachments: [],
      stages: [{ id: `s${id}`, name: '部門主管', approverId: 8 }],
      status: 'in_review',
      currentStageIndex: 0,
      submittedAt: '2026-12-29T01:00:00.000Z',
      updatedAt: '2026-12-29T01:00:00.000Z',
      history: [],
      ...overrides,
    },
    names: [
      [5, '王小明'],
      [8, '陳志豪'],
    ],
  }
}

/** 假的後端：每個登入者各自的三份清單 */
function fakeApi(boxes: Record<number, Partial<Record<Box, ConvertedRequest[]>>>, viewer: () => number) {
  const api = {
    fetchBox: vi.fn(async (box: Box) => boxes[viewer()]?.[box] ?? []),
    fetchRequest: vi.fn(async (id: string): Promise<ConvertedRequest> => {
      throw new ApiError(404, `Approval request ${id} not found`)
    }),
  }
  return api as typeof api & ApprovalsApi
}

const ids = (list: readonly ApprovalRequest[]) => list.map((item) => item.id)
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('Loading approval lists from the backend', () => {
  // spectra-scenario: approval-backend / A request in two boxes appears once
  it('request 7 returned in box=mine and in box=reviewed appears once in the merged list', async () => {
    const api = fakeApi({ 5: { mine: [request('7'), request('8')], reviewed: [request('7')], pending: [request('9')] } }, () => 5)
    const store = createApiApprovalStore(api)
    store.setViewer(5)
    expect(store.getStatus()).toBe('loading')
    await flush()
    expect(store.getStatus()).toBe('ready')
    expect(ids(store.getSnapshot()).sort()).toEqual(['7', '8', '9'])
    expect(api.fetchBox.mock.calls.map(([box]) => box).sort()).toEqual(['mine', 'pending', 'reviewed'])
  })

  // spectra-scenario: approval-backend / Switching users clears the previous lists
  it('after user A signs out and user B signs in, none of A’s requests is shown while B’s lists load', async () => {
    let viewer = 5
    const pendingB: (() => void)[] = []
    const api = fakeApi({ 5: { mine: [request('1')] }, 6: { mine: [request('2', { applicantId: 6 })] } }, () => viewer)
    const store = createApiApprovalStore(api)
    store.setViewer(5)
    await flush()
    expect(ids(store.getSnapshot())).toEqual(['1'])

    api.fetchBox.mockImplementation(async (box: Box) => {
      await new Promise<void>((resolve) => pendingB.push(resolve))
      return box === 'mine' ? [request('2', { applicantId: 6 })] : []
    })
    store.setViewer(null)
    expect(store.getSnapshot()).toEqual([])
    viewer = 6
    store.setViewer(6)
    expect(store.getSnapshot()).toEqual([])
    expect(store.getStatus()).toBe('loading')
    for (const release of pendingB) release()
    await flush()
    expect(ids(store.getSnapshot())).toEqual(['2'])
  })

  it('a response for the previous user that arrives after switching is ignored', async () => {
    let releaseA: () => void = () => {}
    const api = fakeApi({}, () => 5)
    api.fetchBox.mockImplementation(async (box: Box) => {
      if (box === 'mine') await new Promise<void>((resolve) => (releaseA = resolve))
      return box === 'mine' ? [request('1')] : []
    })
    const store = createApiApprovalStore(api)
    store.setViewer(5)
    api.fetchBox.mockImplementation(async () => [])
    store.setViewer(6)
    await flush()
    releaseA()
    await flush()
    expect(store.getSnapshot()).toEqual([])
    expect(store.getStatus()).toBe('ready')
  })

  it('the first load failing shows the error state, and retrying loads the lists', async () => {
    const api = fakeApi({ 5: { mine: [request('1')] } }, () => 5)
    api.fetchBox.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    const store = createApiApprovalStore(api)
    store.setViewer(5)
    await flush()
    expect(store.getStatus()).toBe('error')
    await store.reload()
    expect(store.getStatus()).toBe('ready')
    expect(ids(store.getSnapshot())).toEqual(['1'])
  })

  it('a later reload that fails keeps the requests already shown', async () => {
    const api = fakeApi({ 5: { mine: [request('1')] } }, () => 5)
    const store = createApiApprovalStore(api)
    store.setViewer(5)
    await flush()
    api.fetchBox.mockRejectedValue(new ApiError(0, '無法連線到伺服器'))
    await store.reload()
    expect(store.getStatus()).toBe('ready')
    expect(ids(store.getSnapshot())).toEqual(['1'])
  })

  it('subscribers are told when the lists change', async () => {
    const api = fakeApi({ 5: { mine: [request('1')] } }, () => 5)
    const store = createApiApprovalStore(api)
    const listener = vi.fn()
    store.subscribe(listener)
    store.setViewer(5)
    await flush()
    expect(listener).toHaveBeenCalled()
  })

  it('remembers the names in the responses so pages can show them', async () => {
    const api = fakeApi({ 5: { mine: [request('1')] } }, () => 5)
    const store = createApiApprovalStore(api)
    store.setViewer(5)
    await flush()
    expect(nameOf(8)).toBe('陳志豪')
  })

  // spectra-scenario: approval-backend / Opening an unknown request id
  it('a request opened by URL that is not in the lists is loaded by id; 404 reports it as not found', async () => {
    const api = fakeApi({ 5: {} }, () => 5)
    api.fetchRequest.mockImplementation(async (id: string) => {
      if (id === '20') return request('20')
      throw new ApiError(404, 'Approval request not found')
    })
    const store = createApiApprovalStore(api)
    store.setViewer(5)
    await flush()

    expect(await store.loadRequest('20')).toBe('found')
    expect(ids(store.getSnapshot())).toEqual(['20'])
    expect(await store.loadRequest('999')).toBe('notFound')
    expect(store.requestStatus('999')).toBe('notFound')
    expect(api.fetchRequest).toHaveBeenCalledWith('999')
  })

  it('a request already in the lists is not loaded again', async () => {
    const api = fakeApi({ 5: { mine: [request('1')] } }, () => 5)
    const store = createApiApprovalStore(api)
    store.setViewer(5)
    await flush()
    expect(await store.loadRequest('1')).toBe('found')
    expect(api.fetchRequest).not.toHaveBeenCalled()
  })
})

describe('reloadWhenVisible', () => {
  it('reloads when the browser tab becomes visible after being hidden', () => {
    const target = new EventTarget() as EventTarget & { visibilityState: DocumentVisibilityState }
    target.visibilityState = 'hidden'
    const store = { reload: vi.fn(async () => {}) }
    const stop = reloadWhenVisible(store, target)
    target.dispatchEvent(new Event('visibilitychange'))
    expect(store.reload).not.toHaveBeenCalled()
    target.visibilityState = 'visible'
    target.dispatchEvent(new Event('visibilitychange'))
    expect(store.reload).toHaveBeenCalledTimes(1)
    stop()
    target.dispatchEvent(new Event('visibilitychange'))
    expect(store.reload).toHaveBeenCalledTimes(1)
  })
})
