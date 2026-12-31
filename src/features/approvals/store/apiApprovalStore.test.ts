import { describe, expect, it, vi } from 'vitest'
import type { ConvertedRequest } from '../api/approvalDto'
import { NOT_FOUND_MESSAGE, type Box } from '../api/approvalsApi'
import { ApiError } from '../../../lib/api/client'
import type { ApprovalRequest, DraftFields } from '../domain/types'
import { requestVersion, STALE_MESSAGE } from './approvalStore'
import {
  ATTACHMENTS_SETTLED_REASON,
  attachmentsChangedMessage,
  attachmentsGoneMessage,
  createApiApprovalStore,
  LATEST_UNAVAILABLE,
  latestCheckFailedMessage,
  missingFileMessage,
  reloadWhenVisible,
  SAVED_NOT_SUBMITTED,
  type ApprovalsApi,
} from './apiApprovalStore'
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

describe('Approval actions call the backend: review and withdraw', () => {
  /** 已讀到清單的 store：申請 12 在第一關（簽核人 8），revision 3 */
  async function storeWith(overrides: Partial<ApprovalRequest> = {}) {
    const api = fakeApi({ 8: { pending: [request('12', { revision: 3, ...overrides })] } }, () => 8)
    const reviewed = request('12', { revision: 4, status: 'approved', currentStageIndex: null })
    Object.assign(api, {
      reviewRequest: vi.fn(async () => reviewed),
      withdrawRequest: vi.fn(async () => request('12', { revision: 4, status: 'withdrawn', currentStageIndex: null })),
    })
    const onChanged = vi.fn()
    const store = createApiApprovalStore(api, { onReviewed: onChanged })
    store.setViewer(8)
    await flush()
    return {
      api: api as typeof api & { reviewRequest: ReturnType<typeof vi.fn>; withdrawRequest: ReturnType<typeof vi.fn> },
      store,
      onChanged,
    }
  }

  // spectra-scenario: approval-backend / Approving the last stage
  it('approving the last stage sends PUT review with action approve and the revision, and the request shows 已核准', async () => {
    const { api, store, onChanged } = await storeWith()
    const result = await store.dispatch('12', { type: 'approve', comment: '' }, 8, '3')
    expect(api.reviewRequest).toHaveBeenCalledWith('12', 3, { action: 'approve', comment: '', notifyApplicant: false })
    expect(result).toMatchObject({ ok: true, persisted: true, request: { status: 'approved', revision: 4 } })
    expect(store.getSnapshot().find((item) => item.id === '12')?.status).toBe('approved')
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('return trims the comment and sends notify_applicant', async () => {
    const { api, store } = await storeWith()
    await store.dispatch('12', { type: 'return', comment: '  請補件 ', notifyApplicant: true }, 8, '3')
    expect(api.reviewRequest).toHaveBeenCalledWith('12', 3, { action: 'return', comment: '請補件', notifyApplicant: true })
  })

  it('a return without a comment is refused before calling the backend, with the usual field message', async () => {
    const { api, store } = await storeWith()
    const result = await store.dispatch('12', { type: 'return', comment: ' ', notifyApplicant: false }, 8, '3')
    expect(result).toEqual({ ok: false, error: { message: '請填寫退回原因', field: 'comment' } })
    expect(api.reviewRequest).not.toHaveBeenCalled()
  })

  it('withdraw sends PUT withdraw with the revision and reloads the pending count', async () => {
    const { api, store, onChanged } = await storeWith({ applicantId: 8, stages: [{ id: 's', name: '部門主管', approverId: 3 }] })
    const result = await store.dispatch('12', { type: 'withdraw' }, 8, '3')
    expect(api.withdrawRequest).toHaveBeenCalledWith('12', 3)
    expect(result).toMatchObject({ ok: true, request: { status: 'withdrawn' } })
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  // spectra-scenario: approval-backend / Another approver acted first
  it('409 STALE_DATA shows the update message with the request at revision 4, and approving again sends revision 4', async () => {
    const { api, store } = await storeWith()
    const latest = request('12', { revision: 4, currentStageIndex: 0 })
    api.reviewRequest.mockRejectedValueOnce(new ApiError(409, 'The request has been updated by someone else', 'STALE_DATA'))
    api.fetchRequest.mockResolvedValueOnce(latest)

    const first = await store.dispatch('12', { type: 'approve', comment: '同意' }, 8, '3')
    expect(first).toEqual({
      ok: false,
      error: { message: '這筆申請已在其他分頁更新，這次的操作沒有送出，請確認最新內容後再操作' },
      latest: latest.request,
    })
    expect(store.getSnapshot().find((item) => item.id === '12')?.revision).toBe(4)

    const version = requestVersion(first.ok ? first.request : first.latest!)
    expect(version).toBe('4')
    await store.dispatch('12', { type: 'approve', comment: '同意' }, 8, version)
    expect(api.reviewRequest).toHaveBeenLastCalledWith('12', 4, { action: 'approve', comment: '同意', notifyApplicant: false })
  })

  it('NOT_CURRENT_APPROVER shows that the status changed and loads the latest request', async () => {
    const { api, store } = await storeWith()
    const latest = request('12', { revision: 5, status: 'rejected', currentStageIndex: null })
    api.reviewRequest.mockRejectedValueOnce(new ApiError(403, 'You are not the approver', 'NOT_CURRENT_APPROVER'))
    api.fetchRequest.mockResolvedValueOnce(latest)
    const result = await store.dispatch('12', { type: 'approve', comment: '' }, 8, '3')
    expect(result).toMatchObject({ ok: false, error: { message: '這筆申請的狀態已改變，請確認最新內容後再操作' }, latest: { revision: 5 } })
  })

  // spectra-scenario: approval-backend / Server cannot be reached while rejecting
  it('a reject that cannot reach the server is not applied and the list stays as it was', async () => {
    const { api, store } = await storeWith()
    api.reviewRequest.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    const before = store.getSnapshot()
    const result = await store.dispatch('12', { type: 'reject', comment: '不同意', notifyApplicant: false }, 8, '3')
    expect(result).toEqual({ ok: false, error: { message: '無法連線到伺服器，這次的操作沒有送出，請稍後再試' } })
    expect(store.getSnapshot()).toBe(before)
  })
})

describe('Approval actions call the backend: save draft, submit and resubmit', () => {
  const file = (name: string) => new File(['%PDF'], name, { type: 'application/pdf' })
  const local = (id: string, name: string) => ({ id, name, mimeType: 'application/pdf', size: 4 })
  const stage = { id: 'local-stage', name: '部門主管', approverId: 8 }

  /** 假的後端：建立、修改、上傳、刪除、送出都照實回應；revision 每次異動加 1 */
  function draftApi(existing: ConvertedRequest[] = []) {
    let saved: ApprovalRequest | null = existing[0]?.request ?? null
    let nextAttachment = 41
    const reply = () => ({ request: structuredClone(saved!), names: [] as [number, string][] })
    const api = fakeApi({ 5: { mine: existing } }, () => 5)
    const extra = {
      fetchRequest: vi.fn(async (): Promise<ConvertedRequest> => reply()),
      createDraft: vi.fn(async (fields: { formType: string; subject: string; description: string; stages: unknown[] }) => {
        saved = request('12', {
          revision: 1,
          number: null,
          status: 'draft',
          currentStageIndex: null,
          submittedAt: null,
          subject: fields.subject,
          description: fields.description,
          stages: [{ id: '31', name: '部門主管', approverId: 8 }],
          attachments: [],
        }).request
        return reply()
      }),
      updateDraft: vi.fn(async (_id: string, revision: number, changes: Record<string, unknown>) => {
        saved = { ...saved!, ...(changes as Partial<ApprovalRequest>), revision: revision + 1 }
        return reply()
      }),
      uploadAttachment: vi.fn(async (_id: string, uploaded: File) => {
        const attachment = { id: String(nextAttachment++), name: uploaded.name, mimeType: uploaded.type, size: uploaded.size }
        saved = { ...saved!, attachments: [...saved!.attachments, attachment] }
        return attachment
      }),
      deleteAttachment: vi.fn(async (_id: string, attachmentId: string) => {
        saved = { ...saved!, attachments: saved!.attachments.filter((item) => item.id !== attachmentId) }
      }),
      submitRequest: vi.fn(async (_id: string, revision: number, attachmentIds: readonly string[]) => {
        // 和後端一樣核對附件：不看順序，和目前的附件不同就回 409、不送出
        const current = saved!.attachments.map((item) => item.id).sort()
        if (JSON.stringify([...attachmentIds].sort()) !== JSON.stringify(current)) {
          throw new ApiError(409, 'Attachments have changed', 'ATTACHMENTS_CHANGED')
        }
        saved = { ...saved!, revision: revision + 1, status: 'in_review', currentStageIndex: 0, number: 'SF-20261229-001' }
        return reply()
      }),
    }
    Object.assign(api, extra)
    return api as typeof api & typeof extra
  }

  async function open(api: ReturnType<typeof draftApi>, files: Record<string, File> = {}, release: (id: string) => void = () => {}) {
    const store = createApiApprovalStore(api, { fileOf: (id) => files[id], release })
    store.setViewer(5)
    await flush()
    return store
  }

  const fields = (overrides: Partial<DraftFields> = {}): DraftFields => ({
    formType: 'purchase',
    subject: '採購筆電',
    description: '新進人員使用',
    attachments: [],
    stages: [stage],
    ...overrides,
  })

  it('submitting a new request creates the draft, uploads its attachments in order, then submits', async () => {
    const api = draftApi()
    const store = await open(api, { a: file('a.pdf'), b: file('b.pdf') })
    const result = await store.dispatch(
      null,
      { type: 'submit', fields: fields({ attachments: [local('a', 'a.pdf'), local('b', 'b.pdf')] }) },
      5,
    )
    expect(api.createDraft).toHaveBeenCalledWith({
      formType: 'purchase',
      subject: '採購筆電',
      description: '新進人員使用',
      stages: [stage],
    })
    expect(api.uploadAttachment.mock.calls.map(([, uploaded]) => uploaded.name)).toEqual(['a.pdf', 'b.pdf'])
    expect(api.submitRequest).toHaveBeenCalledWith('12', 1, ['41', '42'])
    expect(result).toMatchObject({ ok: true, request: { status: 'in_review', attachments: [{ name: 'a.pdf' }, { name: 'b.pdf' }] } })
  })

  it('saving a new draft creates it and does not submit', async () => {
    const api = draftApi()
    const store = await open(api)
    const result = await store.dispatch(null, { type: 'saveDraft', fields: fields() }, 5)
    expect(result).toMatchObject({ ok: true, request: { id: '12', status: 'draft' } })
    expect(api.submitRequest).not.toHaveBeenCalled()
    expect(ids(store.getSnapshot())).toContain('12')
  })

  // spectra-scenario: approval-backend / Editing a returned request sends only changed fields
  it('changing only the subject of a saved draft sends a PATCH with subject and revision only', async () => {
    const existing = request('12', {
      revision: 3,
      status: 'draft',
      currentStageIndex: null,
      number: null,
      subject: '舊主旨',
      stages: [stage],
    })
    const api = draftApi([existing])
    const store = await open(api)
    await store.dispatch('12', { type: 'saveDraft', fields: fields({ subject: '新主旨', description: '說明' }) }, 5, '3')
    expect(api.updateDraft).toHaveBeenCalledWith('12', 3, { subject: '新主旨' })
  })

  // spectra-scenario: approval-backend / Editing a returned request sends only changed fields
  it('resubmitting a returned request with only the subject changed patches the subject, then submits with the new revision', async () => {
    const existing = request('12', { revision: 3, status: 'returned', currentStageIndex: null, subject: '舊主旨', stages: [stage] })
    const api = draftApi([existing])
    const store = await open(api)
    const result = await store.dispatch('12', { type: 'resubmit', fields: fields({ subject: '新主旨', description: '說明' }) }, 5, '3')
    expect(api.updateDraft).toHaveBeenCalledWith('12', 3, { subject: '新主旨' })
    expect(api.submitRequest).toHaveBeenCalledWith('12', 4, [])
    expect(result.ok).toBe(true)
  })

  it('nothing changed: no PATCH, the submit uses the revision the page saw', async () => {
    const existing = request('12', { revision: 3, status: 'draft', currentStageIndex: null, subject: '採購筆電', stages: [stage] })
    const api = draftApi([existing])
    const store = await open(api)
    await store.dispatch('12', { type: 'submit', fields: fields({ description: '說明' }) }, 5, '3')
    expect(api.updateDraft).not.toHaveBeenCalled()
    expect(api.submitRequest).toHaveBeenCalledWith('12', 3, [])
  })

  // spectra-scenario: approval-backend / Removing an attachment from a draft
  it('removing one of two attachments from a saved draft deletes it and keeps the other', async () => {
    const existing = request('12', {
      revision: 3,
      status: 'draft',
      currentStageIndex: null,
      subject: '採購筆電',
      stages: [stage],
      attachments: [local('41', 'a.pdf'), local('42', 'b.pdf')],
    })
    const api = draftApi([existing])
    const store = await open(api)
    const result = await store.dispatch(
      '12',
      { type: 'saveDraft', fields: fields({ description: '說明', attachments: [local('41', 'a.pdf')] }) },
      5,
      '3',
    )
    expect(api.deleteAttachment).toHaveBeenCalledWith('12', '42')
    expect(result).toMatchObject({ ok: true, request: { attachments: [{ id: '41' }] } })
  })

  // spectra-scenario: approval-backend / Upload fails after the draft is created
  it('second upload failing: 已存成草稿，尚未送出 with the reason, the draft is listed with the first attachment, and retrying uploads only the second', async () => {
    const api = draftApi()
    const store = await open(api, { a: file('a.pdf'), b: file('b.pdf') })
    // 第一個照常上傳（後端記下附件 41），第二個連不上
    api.uploadAttachment.mockImplementationOnce(api.uploadAttachment.getMockImplementation()!)
    api.uploadAttachment.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))

    const first = await store.dispatch(
      null,
      { type: 'submit', fields: fields({ attachments: [local('a', 'a.pdf'), local('b', 'b.pdf')] }) },
      5,
    )
    expect(first).toMatchObject({
      ok: false,
      error: { message: '已存成草稿，尚未送出：無法連線到伺服器' },
      savedDraft: { id: '12', status: 'draft', attachments: [{ id: '41', name: 'a.pdf' }] },
      failedAttachments: ['b'],
    })
    expect(store.getSnapshot().find((item) => item.id === '12')).toMatchObject({ status: 'draft', attachments: [{ id: '41' }] })
    expect(api.submitRequest).not.toHaveBeenCalled()

    api.uploadAttachment.mockClear()
    const draft = first.ok ? first.request : first.savedDraft!
    const retry = await store.dispatch(
      '12',
      { type: 'submit', fields: fields({ attachments: [...draft.attachments, local('b', 'b.pdf')] }) },
      5,
      requestVersion(draft),
    )
    expect(api.createDraft).toHaveBeenCalledTimes(1)
    expect(api.uploadAttachment.mock.calls.map(([, uploaded]) => uploaded.name)).toEqual(['b.pdf'])
    expect(retry.ok).toBe(true)
  })

  // spectra-scenario: approval-backend / Submit call fails after the draft is saved
  it('the submit call failing after the save: 已存成草稿，尚未送出：無法連線到伺服器 and the request stays 草稿', async () => {
    const api = draftApi()
    const store = await open(api)
    api.submitRequest.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    const result = await store.dispatch(null, { type: 'submit', fields: fields() }, 5)
    expect(result).toMatchObject({
      ok: false,
      error: { message: '已存成草稿，尚未送出：無法連線到伺服器' },
      savedDraft: { status: 'draft' },
    })
    expect(store.getSnapshot().find((item) => item.id === '12')?.status).toBe('draft')
  })

  it('the first call failing saves nothing and shows the reason', async () => {
    const api = draftApi()
    const store = await open(api)
    api.createDraft.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    const result = await store.dispatch(null, { type: 'submit', fields: fields() }, 5)
    expect(result).toEqual({ ok: false, error: { message: '無法連線到伺服器，這次的操作沒有送出，請稍後再試' } })
    expect(store.getSnapshot()).toEqual([])
  })

  it('INCOMPLETE from submit after the save keeps the field errors with the saved draft', async () => {
    const api = draftApi()
    const store = await open(api)
    api.submitRequest.mockRejectedValueOnce(new ApiError(400, 'Some fields are required', 'INCOMPLETE', [], { fields: ['description'] }))
    const result = await store.dispatch(null, { type: 'submit', fields: fields() }, 5)
    expect(result).toMatchObject({
      ok: false,
      error: { message: '已存成草稿，尚未送出：請填寫內容說明', field: 'description', fieldErrors: { description: '請填寫內容說明' } },
      savedDraft: { id: '12' },
    })
  })

  it('a missing required field is refused before any call, with the usual field message', async () => {
    const api = draftApi()
    const store = await open(api)
    const result = await store.dispatch(null, { type: 'submit', fields: fields({ subject: ' ' }) }, 5)
    expect(result).toEqual({ ok: false, error: { message: '請填寫主旨', field: 'subject' } })
    expect(api.createDraft).not.toHaveBeenCalled()
  })

  // 審查：切換帳號後，舊帳號的附件失敗會寫回草稿
  it('switching users while an upload is pending: the upload failing afterwards does not put the previous user’s draft into the new list', async () => {
    const api = draftApi()
    let failUpload: (error: unknown) => void = () => {}
    api.uploadAttachment.mockImplementationOnce(() => new Promise((_, reject) => (failUpload = reject)))
    const store = await open(api, { a: file('a.pdf'), b: file('b.pdf') })
    const pending = store.dispatch(null, { type: 'submit', fields: fields({ attachments: [local('a', 'a.pdf'), local('b', 'b.pdf')] }) }, 5)
    await flush()
    expect(api.uploadAttachment).toHaveBeenCalledTimes(1)

    store.setViewer(6)
    await flush()
    failUpload(new ApiError(0, '無法連線到伺服器'))
    expect(await pending).toEqual({ ok: false, error: { message: '' } })
    expect(store.getViewer()).toBe(6)
    expect(store.getSnapshot()).toEqual([])
  })

  it('switching users while an upload is pending: the upload succeeding afterwards sends neither the next file nor the submit', async () => {
    const api = draftApi()
    let finishUpload: (attachment: ApprovalRequest['attachments'][number]) => void = () => {}
    api.uploadAttachment.mockImplementationOnce(() => new Promise((resolve) => (finishUpload = resolve)))
    const store = await open(api, { a: file('a.pdf'), b: file('b.pdf') })
    const pending = store.dispatch(null, { type: 'submit', fields: fields({ attachments: [local('a', 'a.pdf'), local('b', 'b.pdf')] }) }, 5)
    await flush()

    store.setViewer(6)
    await flush()
    finishUpload(local('41', 'a.pdf'))
    expect(await pending).toEqual({ ok: false, error: { message: '' } })
    expect(api.uploadAttachment).toHaveBeenCalledTimes(1)
    expect(api.submitRequest).not.toHaveBeenCalled()
    expect(store.getSnapshot()).toEqual([])
  })

  it('switching users while deleting an attachment: the delete failing afterwards does not put the draft into the new list', async () => {
    const existing = request('12', {
      revision: 3,
      status: 'draft',
      currentStageIndex: null,
      subject: '採購筆電',
      stages: [stage],
      attachments: [local('41', 'a.pdf')],
    })
    const api = draftApi([existing])
    let failDelete: (error: unknown) => void = () => {}
    api.deleteAttachment.mockImplementationOnce(() => new Promise((_, reject) => (failDelete = reject)))
    const store = await open(api)
    const pending = store.dispatch('12', { type: 'saveDraft', fields: fields({ description: '說明', attachments: [] }) }, 5, '3')
    await flush()
    expect(api.deleteAttachment).toHaveBeenCalledTimes(1)

    api.fetchBox.mockImplementation(async () => [])
    store.setViewer(6)
    await flush()
    failDelete(new ApiError(0, '無法連線到伺服器'))
    expect(await pending).toEqual({ ok: false, error: { message: '' } })
    expect(store.getSnapshot()).toEqual([])
  })

  // 審查：送出遇到版本衝突，重試一直用舊版本
  it('submitting an unchanged draft gets 409 STALE_DATA: the result carries revision 4 from the backend, not a saved draft, and submitting again sends revision 4', async () => {
    const existing = request('12', { revision: 3, status: 'draft', currentStageIndex: null, subject: '採購筆電', stages: [stage] })
    const api = draftApi([existing])
    const store = await open(api)
    api.submitRequest.mockRejectedValueOnce(new ApiError(409, 'The request has changed', 'STALE_DATA'))
    // 送出前先讀一次最新的申請（仍是第 3 版）；送出遇到 409 後補讀到第 4 版，再送一次前讀到的也是第 4 版
    const newer = () => request('12', { revision: 4, status: 'draft', currentStageIndex: null, subject: '採購桌機', stages: [stage] })
    api.fetchRequest.mockResolvedValueOnce(existing).mockResolvedValueOnce(newer()).mockResolvedValueOnce(newer())

    const first = await store.dispatch('12', { type: 'submit', fields: fields({ description: '說明' }) }, 5, '3')
    expect(first).toMatchObject({ ok: false, error: { message: STALE_MESSAGE }, latest: { revision: 4, subject: '採購桌機' } })
    expect(first).not.toHaveProperty('savedDraft')
    expect(store.getSnapshot().find((item) => item.id === '12')).toMatchObject({ revision: 4, subject: '採購桌機' })

    const latest = first.ok ? first.request : first.latest!
    await store.dispatch('12', { type: 'submit', fields: fields({ subject: '採購桌機', description: '說明' }) }, 5, requestVersion(latest))
    expect(api.submitRequest).toHaveBeenLastCalledWith('12', 4, [])
  })

  it('409 from submit when the latest request cannot be read: says so and does not report the draft as saved', async () => {
    const existing = request('12', { revision: 3, status: 'draft', currentStageIndex: null, subject: '採購筆電', stages: [stage] })
    const api = draftApi([existing])
    const store = await open(api)
    api.submitRequest.mockRejectedValueOnce(new ApiError(409, 'The request has changed', 'STALE_DATA'))
    // 送出前的讀取成功（仍是第 3 版），送出遇到 409 後的補讀失敗
    api.fetchRequest.mockResolvedValueOnce(existing).mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    const result = await store.dispatch('12', { type: 'submit', fields: fields({ description: '說明' }) }, 5, '3')
    expect(result).toEqual({ ok: false, error: { message: LATEST_UNAVAILABLE } })
  })

  describe('409 ATTACHMENTS_CHANGED from submit (#164)', () => {
    /** 草稿第 3 版有附件 40；送出前的讀取仍看到 40，送出時後端核對附件 */
    async function submitWhile(changeBeforeSubmit: (api: ReturnType<typeof draftApi>) => Promise<void> | void) {
      const existing = request('12', {
        revision: 3,
        status: 'draft',
        currentStageIndex: null,
        subject: '採購筆電',
        description: '新進人員使用',
        stages: [stage],
        attachments: [local('40', 'quote.pdf')],
      })
      const api = draftApi([existing])
      const store = await open(api)
      const submit = api.submitRequest.getMockImplementation()!
      api.submitRequest.mockImplementationOnce(async (...args) => {
        await changeBeforeSubmit(api)
        return submit(...args)
      })
      const result = await store.dispatch(
        '12',
        { type: 'submit', fields: fields({ attachments: [local('40', 'quote.pdf')] }), knownAttachmentIds: ['40'] },
        5,
        '3',
      )
      return { api, store, result }
    }

    // spectra-scenario: approval-backend / Another tab deleted an attachment right before the submit
    it('another tab deleted 40 after the last read: reads the request again, removes 40 from the form, and submits once after confirming', async () => {
      const { api, store, result } = await submitWhile((api) => api.deleteAttachment('12', '40'))
      expect(api.submitRequest).toHaveBeenCalledWith('12', 3, ['40'])
      expect(result).toMatchObject({
        ok: false,
        error: { message: attachmentsGoneMessage(['quote.pdf'], false, true) },
        savedDraft: { revision: 3, attachments: [] },
        failedAttachments: [],
        removedElsewhereIds: ['40'],
      })
      expect(store.getSnapshot().find((item) => item.id === '12')).toMatchObject({ status: 'draft', attachments: [] })

      const retried = await store.dispatch('12', { type: 'submit', fields: fields(), knownAttachmentIds: [] }, 5, '3')
      expect(retried).toMatchObject({ ok: true, request: { status: 'in_review' } })
      expect(api.submitRequest).toHaveBeenLastCalledWith('12', 3, [])
    })

    it('another tab added an attachment after the last read: the form gets it and nothing is submitted', async () => {
      const { result } = await submitWhile(async (api) => {
        await api.uploadAttachment('12', file('internal.pdf'))
      })
      expect(result).toMatchObject({
        ok: false,
        error: { message: attachmentsChangedMessage([], ['internal.pdf'], { fieldsSaved: false, filesChanged: false }, true) },
        savedDraft: { attachments: [{ id: '40' }, { id: '41', name: 'internal.pdf' }] },
        removedElsewhereIds: [],
      })
    })

    it('the request cannot be read after the 409: says the draft is saved but not submitted', async () => {
      // 後端回 409（模擬其他分頁剛刪掉又放回），之後的讀取連不上
      const { result } = await submitWhile((api) => {
        api.fetchRequest.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
        throw new ApiError(409, 'Attachments have changed', 'ATTACHMENTS_CHANGED')
      })
      // 審查（zxc 1）：原因用補讀失敗的原因，和送出前的核對一致
      expect(result).toMatchObject({
        ok: false,
        error: { message: SAVED_NOT_SUBMITTED + '無法連線到伺服器' },
        savedDraft: { revision: 3, attachments: [{ id: '40' }] },
        failedAttachments: [],
      })
    })

    // 審查（zxc 1）：補讀回 404 時訊息不對，舊草稿也留在清單
    it('the request read after the 409 is gone (404): shows not found and removes it from the list', async () => {
      const { store, result } = await submitWhile((api) => {
        api.fetchRequest.mockRejectedValueOnce(new ApiError(404, 'Not found'))
        throw new ApiError(409, 'Attachments have changed', 'ATTACHMENTS_CHANGED')
      })
      expect(result).toEqual({ ok: false, error: { message: NOT_FOUND_MESSAGE } })
      expect(ids(store.getSnapshot())).not.toContain('12')
      expect(store.requestStatus('12')).toBe('notFound')
    })

    it('signed out while reading after the 409: left to the shared sign-in handling', async () => {
      const { result } = await submitWhile((api) => {
        api.fetchRequest.mockRejectedValueOnce(new ApiError(401, 'Unauthorized'))
        throw new ApiError(409, 'Attachments have changed', 'ATTACHMENTS_CHANGED')
      })
      expect(result).toEqual({ ok: false, error: { message: '' } })
    })

    // 審查（zxc 2）：表單已是最新內容，再送一次即可，不必重新載入
    it('the request read after the 409 has the same attachments: still not submitted, the form shows the latest request', async () => {
      const { api, result } = await submitWhile(() => {
        throw new ApiError(409, 'Attachments have changed', 'ATTACHMENTS_CHANGED')
      })
      expect(result).toMatchObject({
        ok: false,
        error: { message: SAVED_NOT_SUBMITTED + ATTACHMENTS_SETTLED_REASON },
        savedDraft: { revision: 3, attachments: [{ id: '40' }] },
      })
      expect(api.submitRequest).toHaveBeenCalledTimes(1)
    })

    it('the check after an upload gets 404: shows not found and removes the request, the same as after the 409', async () => {
      const existing = request('12', { revision: 3, status: 'draft', currentStageIndex: null, subject: '採購筆電', stages: [stage] })
      const api = draftApi([existing])
      const store = await open(api, { b: file('b.pdf') })
      // 異動附件前的讀取成功，上傳後的核對讀到 404
      api.fetchRequest.mockResolvedValueOnce(existing).mockRejectedValueOnce(new ApiError(404, 'Not found'))
      const result = await store.dispatch(
        '12',
        { type: 'submit', fields: fields({ description: '說明', attachments: [local('b', 'b.pdf')] }), knownAttachmentIds: [] },
        5,
        '3',
      )
      expect(api.uploadAttachment).toHaveBeenCalledTimes(1)
      expect(api.submitRequest).not.toHaveBeenCalled()
      expect(result).toEqual({ ok: false, error: { message: NOT_FOUND_MESSAGE } })
      expect(ids(store.getSnapshot())).not.toContain('12')
    })

    it('the request read after the 409 has a newer revision: handled as a version conflict', async () => {
      const { result } = await submitWhile(async (api) => {
        await api.deleteAttachment('12', '40')
        await api.updateDraft('12', 3, { subject: '採購桌機' })
      })
      expect(result).toMatchObject({ ok: false, error: { message: STALE_MESSAGE }, latest: { revision: 4, subject: '採購桌機' } })
      expect(result).not.toHaveProperty('savedDraft')
    })
  })

  // 審查：用舊版本表單操作時，可能誤刪其他分頁新上傳的附件
  it('an attachment another tab added after this form loaded is not deleted', async () => {
    const existing = request('12', {
      revision: 3,
      status: 'draft',
      currentStageIndex: null,
      subject: '採購筆電',
      stages: [stage],
      attachments: [local('41', 'a.pdf'), local('42', '其他分頁.pdf')],
    })
    const api = draftApi([existing])
    const store = await open(api)
    const result = await store.dispatch(
      '12',
      { type: 'submit', fields: fields({ description: '說明', attachments: [local('41', 'a.pdf')] }), knownAttachmentIds: ['41'] },
      5,
      '3',
    )
    expect(api.deleteAttachment).not.toHaveBeenCalled()
    // 送出時不能讓使用者沒看過就送出其他分頁新增的附件：先停下來，表單加上它後再確認（#139 ke 1）
    expect(result).toMatchObject({
      ok: false,
      error: { message: attachmentsChangedMessage([], ['其他分頁.pdf'], { fieldsSaved: false, filesChanged: false }, true) },
      savedDraft: { attachments: [{ id: '41' }, { id: '42' }] },
    })
    expect(api.submitRequest).not.toHaveBeenCalled()

    const confirmed = fields({ description: '說明', attachments: [local('41', 'a.pdf'), local('42', '其他分頁.pdf')] })
    const retried = await store.dispatch('12', { type: 'submit', fields: confirmed, knownAttachmentIds: ['41', '42'] }, 5, '3')
    expect(api.deleteAttachment).not.toHaveBeenCalled()
    expect(retried).toMatchObject({ ok: true, request: { attachments: [{ id: '41' }, { id: '42' }] } })
  })

  // 審查（#139 ke 1）：其他分頁新增的附件，可能未經使用者確認就一起送簽
  /** 草稿有 61（quote.pdf），另一個分頁後來加了 internal.xlsx（41） */
  async function addedElsewhere(status: 'draft' | 'returned' = 'draft') {
    const existing = request('12', {
      revision: 3,
      status,
      ...(status === 'draft' ? { currentStageIndex: null } : {}),
      subject: '採購筆電',
      description: '新進人員使用',
      stages: [stage],
      attachments: [local('61', 'quote.pdf')],
    })
    const api = draftApi([existing])
    const store = await open(api, { c: file('c.pdf') })
    await api.uploadAttachment('12', file('internal.xlsx'))
    api.uploadAttachment.mockClear()
    return { api, store }
  }
  const seenQuote = (more: ReturnType<typeof local>[] = []) => fields({ attachments: [local('61', 'quote.pdf'), ...more] })

  it('submitting an unchanged draft with an attachment another tab added: stops, adds it to the form, and submits once after confirming', async () => {
    const { api, store } = await addedElsewhere()
    api.fetchRequest.mockClear()
    const result = await store.dispatch('12', { type: 'submit', fields: seenQuote(), knownAttachmentIds: ['61'] }, 5, '3')
    expect(result).toMatchObject({
      ok: false,
      error: { message: attachmentsChangedMessage([], ['internal.xlsx'], { fieldsSaved: false, filesChanged: false }, true) },
      savedDraft: { revision: 3, attachments: [{ id: '61' }, { id: '41' }] },
      removedElsewhereIds: [],
    })
    expect(api.fetchRequest).toHaveBeenCalledTimes(1)
    expect(api.updateDraft).not.toHaveBeenCalled()
    expect(api.deleteAttachment).not.toHaveBeenCalled()
    expect(api.submitRequest).not.toHaveBeenCalled()

    const confirmed = seenQuote([local('41', 'internal.xlsx')])
    const retried = await store.dispatch('12', { type: 'submit', fields: confirmed, knownAttachmentIds: ['61', '41'] }, 5, '3')
    expect(retried).toMatchObject({ ok: true, request: { status: 'in_review', attachments: [{ id: '61' }, { id: '41' }] } })
    expect(api.submitRequest).toHaveBeenCalledTimes(1)
  })

  it('submitting with a changed subject and an attachment another tab added: the subject is saved, nothing is submitted', async () => {
    const { api, store } = await addedElsewhere()
    const changed = { ...seenQuote(), subject: '採購新筆電' }
    const result = await store.dispatch('12', { type: 'submit', fields: changed, knownAttachmentIds: ['61'] }, 5, '3')
    expect(result).toMatchObject({
      ok: false,
      error: { message: attachmentsChangedMessage([], ['internal.xlsx'], { fieldsSaved: true, filesChanged: false }, true) },
      savedDraft: { revision: 4, subject: '採購新筆電' },
    })
    expect(api.updateDraft).toHaveBeenCalledTimes(1)
    expect(api.submitRequest).not.toHaveBeenCalled()
  })

  it('resubmitting a returned request with an attachment another tab added: stops before the submit', async () => {
    const { api, store } = await addedElsewhere('returned')
    const result = await store.dispatch('12', { type: 'resubmit', fields: seenQuote(), knownAttachmentIds: ['61'] }, 5, '3')
    expect(result).toMatchObject({ ok: false, savedDraft: { attachments: [{ id: '61' }, { id: '41' }] } })
    expect(api.submitRequest).not.toHaveBeenCalled()
  })

  it('an attachment another tab added, while this form removed quote.pdf and added c.pdf: nothing is deleted or uploaded, c.pdf is kept for the retry', async () => {
    const { api, store } = await addedElsewhere()
    const mine = fields({ attachments: [local('c', 'c.pdf')] })
    const result = await store.dispatch('12', { type: 'submit', fields: mine, knownAttachmentIds: ['61'] }, 5, '3')
    expect(result).toMatchObject({ ok: false, failedAttachments: ['c'], savedDraft: { attachments: [{ id: '61' }, { id: '41' }] } })
    expect(api.deleteAttachment).not.toHaveBeenCalled()
    expect(api.uploadAttachment).not.toHaveBeenCalled()
    expect(api.submitRequest).not.toHaveBeenCalled()
  })

  it('saving a draft (not submitting) does not stop for an attachment another tab added', async () => {
    const { api, store } = await addedElsewhere()
    const mine = seenQuote([local('c', 'c.pdf')])
    const result = await store.dispatch('12', { type: 'saveDraft', fields: mine, knownAttachmentIds: ['61'] }, 5, '3')
    expect(result).toMatchObject({ ok: true })
    expect(api.uploadAttachment).toHaveBeenCalledTimes(1)
  })

  // 審查（#139 ke 2）：最後一次核對附件到實際送簽之間，仍可能漏件
  /** 草稿有 61（quote.pdf）；這個表單加了 c.pdf，上傳期間另一個分頁刪掉 61 */
  async function deletedWhileUploading() {
    const { api, store } = await addedElsewhere()
    await api.deleteAttachment('12', '41')
    const upload = api.uploadAttachment.getMockImplementation()!
    api.uploadAttachment.mockImplementationOnce(async (id: string, chosen: File) => {
      const uploaded = await upload(id, chosen)
      await api.deleteAttachment('12', '61')
      return uploaded
    })
    api.deleteAttachment.mockClear()
    return { api, store, mine: seenQuote([local('c', 'c.pdf')]) }
  }

  it('another tab deleting quote.pdf while c.pdf uploads: reads again before submitting, stops, and the retry does not upload c.pdf again', async () => {
    const { api, store, mine } = await deletedWhileUploading()
    api.fetchRequest.mockClear()
    const result = await store.dispatch('12', { type: 'submit', fields: mine, knownAttachmentIds: ['61'] }, 5, '3')
    expect(result).toMatchObject({
      ok: false,
      error: { message: attachmentsChangedMessage(['quote.pdf'], [], { fieldsSaved: false, filesChanged: true }, true) },
      savedDraft: { attachments: [{ id: '42', name: 'c.pdf' }] },
      failedAttachments: [],
      removedElsewhereIds: ['61'],
    })
    expect(api.fetchRequest).toHaveBeenCalledTimes(2)
    expect(api.uploadAttachment).toHaveBeenCalledTimes(1)
    expect(api.submitRequest).not.toHaveBeenCalled()

    const confirmed = fields({ attachments: [local('42', 'c.pdf')] })
    const retried = await store.dispatch('12', { type: 'submit', fields: confirmed, knownAttachmentIds: ['42'] }, 5, '3')
    expect(retried).toMatchObject({ ok: true, request: { status: 'in_review', attachments: [{ id: '42' }] } })
    expect(api.uploadAttachment).toHaveBeenCalledTimes(1)
    expect(api.submitRequest).toHaveBeenCalledTimes(1)
  })

  it('reading again after the upload fails: the upload is kept in the draft and nothing is submitted', async () => {
    const { api, store } = await addedElsewhere()
    await api.deleteAttachment('12', '41')
    api.fetchRequest.mockImplementationOnce(api.fetchRequest.getMockImplementation()!)
    api.fetchRequest.mockRejectedValueOnce(new ApiError(0, '無法連線'))
    const mine = seenQuote([local('c', 'c.pdf')])
    const result = await store.dispatch('12', { type: 'submit', fields: mine, knownAttachmentIds: ['61'] }, 5, '3')
    expect(result).toMatchObject({
      ok: false,
      error: { message: SAVED_NOT_SUBMITTED + '無法連線到伺服器' },
      savedDraft: { attachments: [{ id: '61' }, { id: '42' }] },
      failedAttachments: [],
    })
    expect(api.submitRequest).not.toHaveBeenCalled()
  })

  it('nothing changes while c.pdf uploads: reads again once and submits', async () => {
    const { api, store } = await addedElsewhere()
    await api.deleteAttachment('12', '41')
    api.fetchRequest.mockClear()
    const result = await store.dispatch(
      '12',
      { type: 'submit', fields: seenQuote([local('c', 'c.pdf')]), knownAttachmentIds: ['61'] },
      5,
      '3',
    )
    expect(result).toMatchObject({ ok: true, request: { status: 'in_review', attachments: [{ id: '61' }, { id: '42' }] } })
    expect(api.fetchRequest).toHaveBeenCalledTimes(2)
    expect(api.submitRequest).toHaveBeenCalledTimes(1)
  })

  it('removing an attachment from a form that is out of date deletes nothing and gives the latest request', async () => {
    const existing = request('12', {
      revision: 3,
      status: 'draft',
      currentStageIndex: null,
      subject: '採購筆電',
      stages: [stage],
      attachments: [local('41', 'a.pdf')],
    })
    const api = draftApi([existing])
    const store = await open(api)
    // 其他分頁已改過（revision 4），這個表單仍是第 3 版
    api.fetchRequest.mockResolvedValueOnce(
      request('12', {
        revision: 4,
        status: 'draft',
        currentStageIndex: null,
        subject: '採購筆電',
        stages: [stage],
        attachments: [local('41', 'a.pdf')],
      }),
    )
    const result = await store.dispatch(
      '12',
      { type: 'saveDraft', fields: fields({ description: '說明', attachments: [] }), knownAttachmentIds: ['41'] },
      5,
      '3',
    )
    expect(api.deleteAttachment).not.toHaveBeenCalled()
    expect(result).toMatchObject({ ok: false, error: { message: STALE_MESSAGE }, latest: { revision: 4 } })
  })

  // 審查：重新整理後，表單留著傳不上去的附件
  it('an attachment whose file is no longer available names the file under 附件 and asks to choose it again', async () => {
    const api = draftApi()
    const store = await open(api, {})
    const result = await store.dispatch(null, { type: 'submit', fields: fields({ attachments: [local('gone', '規格.pdf')] }) }, 5)
    expect(result).toMatchObject({
      ok: false,
      error: {
        message: SAVED_NOT_SUBMITTED + missingFileMessage('規格.pdf'),
        fieldErrors: { attachments: '找不到「規格.pdf」的檔案，請移除後重新選擇' },
      },
      failedAttachments: ['gone'],
    })
  })

  // 審查：附件檔案缺少記憶體釋放機制
  it('each uploaded file is released once the backend has it; a file that failed to upload is kept for the retry', async () => {
    const api = draftApi()
    const released: string[] = []
    const store = await open(api, { a: file('a.pdf'), b: file('b.pdf') }, (id) => released.push(id))
    api.uploadAttachment.mockImplementationOnce(api.uploadAttachment.getMockImplementation()!)
    api.uploadAttachment.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    await store.dispatch(null, { type: 'submit', fields: fields({ attachments: [local('a', 'a.pdf'), local('b', 'b.pdf')] }) }, 5)
    expect(released).toEqual(['a'])
  })

  // 審查（00c9215）：送出途中關閉表單會提前釋放待上傳檔案
  it('files chosen when saving are still uploaded after the form releases them while the draft is being created', async () => {
    const api = draftApi()
    const chosen: Record<string, File> = { a: file('a.pdf'), b: file('b.pdf') }
    const store = await open(api, chosen)
    let answer: () => void = () => {}
    const create = api.createDraft.getMockImplementation()!
    api.createDraft.mockImplementationOnce(async (body) => {
      await new Promise<void>((resolve) => (answer = resolve))
      return create(body)
    })
    const saving = store.dispatch(null, { type: 'submit', fields: fields({ attachments: [local('a', 'a.pdf'), local('b', 'b.pdf')] }) }, 5)
    // 表單已關閉，延到下一輪的清理把記住的檔案釋放了
    delete chosen.a
    delete chosen.b
    answer()
    const result = await saving
    expect(result).toMatchObject({ ok: true, request: { status: 'in_review', attachments: [{ name: 'a.pdf' }, { name: 'b.pdf' }] } })
    expect(api.uploadAttachment.mock.calls.map(([, uploaded]) => uploaded.name)).toEqual(['a.pdf', 'b.pdf'])
    expect(api.submitRequest).toHaveBeenCalledTimes(1)
    expect(api.uploadAttachment.mock.invocationCallOrder[1]).toBeLessThan(api.submitRequest.mock.invocationCallOrder[0])
  })

  /** 草稿第 3 版有附件 41；表單載入後，其他分頁刪掉了 41（附件異動不增加 revision） */
  async function deletedElsewhere() {
    const existing = request('12', {
      revision: 3,
      status: 'draft',
      currentStageIndex: null,
      subject: '採購筆電',
      description: '新進人員使用',
      stages: [stage],
      attachments: [local('41', 'old.pdf')],
    })
    const api = draftApi([existing])
    const fileOf = vi.fn((id: string) => (id === 'b' ? file('new.pdf') : undefined))
    const store = createApiApprovalStore(api, { fileOf, release: () => {} })
    store.setViewer(5)
    await flush()
    await api.deleteAttachment('12', '41')
    api.deleteAttachment.mockClear()
    return { api, store, fileOf }
  }

  // 審查（1aa7333、00c9215）：其他分頁已刪掉的後端附件，舊表單會把它當成本機新檔案上傳
  it('an attachment another tab deleted is not uploaded as a new file: saving stops, says so, and retrying uploads only the new file', async () => {
    const { api, store, fileOf } = await deletedElsewhere()
    const kept = fields({ attachments: [local('41', 'old.pdf'), local('b', 'new.pdf')] })
    const result = await store.dispatch('12', { type: 'saveDraft', fields: kept, knownAttachmentIds: ['41'] }, 5, '3')
    expect(result).toMatchObject({
      ok: false,
      error: { message: attachmentsGoneMessage(['old.pdf'], false, false) },
      savedDraft: { revision: 3, attachments: [] },
      failedAttachments: ['b'],
    })
    expect(api.uploadAttachment).not.toHaveBeenCalled()
    expect(api.deleteAttachment).not.toHaveBeenCalled()
    expect(fileOf).not.toHaveBeenCalledWith('41')
    expect(store.getSnapshot().find((item) => item.id === '12')?.attachments).toEqual([])

    // 使用者確認後重試：表單只剩 b，已知附件換成最新的（沒有）
    const retried = await store.dispatch(
      '12',
      { type: 'saveDraft', fields: fields({ attachments: [local('b', 'new.pdf')] }), knownAttachmentIds: [] },
      5,
      '3',
    )
    expect(retried).toMatchObject({ ok: true, request: { attachments: [{ name: 'new.pdf' }] } })
    expect(api.uploadAttachment).toHaveBeenCalledTimes(1)
    expect(api.deleteAttachment).not.toHaveBeenCalled()
  })

  it('an attachment another tab deleted, with the subject also changed: the subject is saved, nothing is uploaded or submitted until confirmed', async () => {
    const { api, store, fileOf } = await deletedElsewhere()
    const kept = fields({ subject: '採購兩台筆電', attachments: [local('41', 'old.pdf'), local('b', 'new.pdf')] })
    const result = await store.dispatch('12', { type: 'submit', fields: kept, knownAttachmentIds: ['41'] }, 5, '3')
    expect(api.updateDraft).toHaveBeenCalledWith('12', 3, { subject: '採購兩台筆電' })
    expect(result).toMatchObject({
      ok: false,
      error: { message: attachmentsGoneMessage(['old.pdf'], true, true) },
      savedDraft: { revision: 4, subject: '採購兩台筆電', attachments: [] },
      failedAttachments: ['b'],
    })
    expect(api.uploadAttachment).not.toHaveBeenCalled()
    expect(api.deleteAttachment).not.toHaveBeenCalled()
    expect(api.submitRequest).not.toHaveBeenCalled()
    expect(fileOf).not.toHaveBeenCalledWith('41')

    const retried = await store.dispatch(
      '12',
      { type: 'submit', fields: fields({ subject: '採購兩台筆電', attachments: [local('b', 'new.pdf')] }), knownAttachmentIds: [] },
      5,
      '4',
    )
    expect(retried).toMatchObject({ ok: true, request: { status: 'in_review', attachments: [{ name: 'new.pdf' }] } })
    expect(api.uploadAttachment).toHaveBeenCalledTimes(1)
    expect(api.submitRequest).toHaveBeenCalledTimes(1)
  })

  // 審查（cc284a8 andy 1）：沒改內容直接送出時沒有讀最新的申請，缺了附件也照樣送簽
  it('submitting an unchanged draft whose attachment another tab deleted: only reads the latest request, says so, and submits once after confirming', async () => {
    const { api, store } = await deletedElsewhere()
    api.fetchRequest.mockClear()
    const kept = fields({ attachments: [local('41', 'old.pdf')] })
    const result = await store.dispatch('12', { type: 'submit', fields: kept, knownAttachmentIds: ['41'] }, 5, '3')
    expect(api.fetchRequest).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject({
      ok: false,
      error: { message: attachmentsGoneMessage(['old.pdf'], false, true) },
      savedDraft: { revision: 3, attachments: [] },
      removedElsewhereIds: ['41'],
    })
    expect(api.updateDraft).not.toHaveBeenCalled()
    expect(api.deleteAttachment).not.toHaveBeenCalled()
    expect(api.uploadAttachment).not.toHaveBeenCalled()
    expect(api.submitRequest).not.toHaveBeenCalled()

    const retried = await store.dispatch('12', { type: 'submit', fields: fields(), knownAttachmentIds: [] }, 5, '3')
    expect(retried).toMatchObject({ ok: true, request: { status: 'in_review', attachments: [] } })
    expect(api.submitRequest).toHaveBeenCalledTimes(1)
  })

  it('reading the latest request fails before submitting an unchanged draft: nothing is submitted and it can be tried again', async () => {
    const { api, store } = await deletedElsewhere()
    api.fetchRequest.mockRejectedValueOnce(new ApiError(0, '無法連線'))
    const kept = fields({ attachments: [local('41', 'old.pdf')] })
    const result = await store.dispatch('12', { type: 'submit', fields: kept, knownAttachmentIds: ['41'] }, 5, '3')
    expect(result).toMatchObject({ ok: false, error: { message: latestCheckFailedMessage(true, '無法連線到伺服器') } })
    expect(result).not.toHaveProperty('savedDraft')
    expect(api.submitRequest).not.toHaveBeenCalled()
    expect(api.deleteAttachment).not.toHaveBeenCalled()

    const again = await store.dispatch('12', { type: 'submit', fields: kept, knownAttachmentIds: ['41'] }, 5, '3')
    expect(again).toMatchObject({ ok: false, removedElsewhereIds: ['41'] })
    expect(api.submitRequest).not.toHaveBeenCalled()
  })

  it('resubmitting an unchanged returned request whose attachment another tab deleted: stops before the submit', async () => {
    const existing = request('12', {
      revision: 3,
      status: 'returned',
      subject: '採購筆電',
      description: '新進人員使用',
      stages: [stage],
      attachments: [local('41', 'old.pdf')],
    })
    const api = draftApi([existing])
    const store = await open(api)
    await api.deleteAttachment('12', '41')
    api.deleteAttachment.mockClear()
    const result = await store.dispatch(
      '12',
      { type: 'resubmit', fields: fields({ attachments: [local('41', 'old.pdf')] }), knownAttachmentIds: ['41'] },
      5,
      '3',
    )
    expect(result).toMatchObject({ ok: false, removedElsewhereIds: ['41'], savedDraft: { attachments: [] } })
    expect(api.submitRequest).not.toHaveBeenCalled()
  })

  // 審查（cc284a8 andy 2）：兩個分頁各刪一份附件，衝突後不能把使用者剛移除的附件放回表單
  /** 草稿有 41、42；這個表單移除了 42，另一個分頁刪掉了 41 */
  async function eachDeletedOne() {
    const existing = request('12', {
      revision: 3,
      status: 'draft',
      currentStageIndex: null,
      subject: '採購筆電',
      description: '新進人員使用',
      stages: [stage],
      attachments: [local('41', 'a.pdf'), local('42', 'b.pdf')],
    })
    const api = draftApi([existing])
    const store = await open(api, { c: file('c.pdf') })
    await api.deleteAttachment('12', '41')
    api.deleteAttachment.mockClear()
    return { api, store }
  }

  it('each tab deleted one attachment: the first try changes nothing, and retrying deletes only the one this form removed', async () => {
    const { api, store } = await eachDeletedOne()
    const result = await store.dispatch(
      '12',
      { type: 'saveDraft', fields: fields({ attachments: [local('41', 'a.pdf')] }), knownAttachmentIds: ['41', '42'] },
      5,
      '3',
    )
    expect(result).toMatchObject({ ok: false, removedElsewhereIds: ['41'], savedDraft: { attachments: [{ id: '42' }] } })
    expect(api.deleteAttachment).not.toHaveBeenCalled()

    // 表單照 RequestFormPage 的做法：不放回 42，但仍把 42 記為已知附件
    const retried = await store.dispatch('12', { type: 'saveDraft', fields: fields(), knownAttachmentIds: ['42'] }, 5, '3')
    expect(retried).toMatchObject({ ok: true, request: { attachments: [] } })
    expect(api.deleteAttachment.mock.calls).toEqual([['12', '42']])
  })

  it('each tab deleted one attachment, with a new file: the new file is kept for the retry and uploaded once', async () => {
    const { api, store } = await eachDeletedOne()
    const result = await store.dispatch(
      '12',
      { type: 'submit', fields: fields({ attachments: [local('41', 'a.pdf'), local('c', 'c.pdf')] }), knownAttachmentIds: ['41', '42'] },
      5,
      '3',
    )
    expect(result).toMatchObject({ ok: false, removedElsewhereIds: ['41'], failedAttachments: ['c'] })
    expect(api.uploadAttachment).not.toHaveBeenCalled()

    const retried = await store.dispatch(
      '12',
      { type: 'submit', fields: fields({ attachments: [local('c', 'c.pdf')] }), knownAttachmentIds: ['42'] },
      5,
      '3',
    )
    expect(retried).toMatchObject({ ok: true, request: { status: 'in_review', attachments: [{ name: 'c.pdf' }] } })
    expect(api.deleteAttachment.mock.calls).toEqual([['12', '42']])
    expect(api.uploadAttachment).toHaveBeenCalledTimes(1)
    expect(api.submitRequest).toHaveBeenCalledTimes(1)
  })

  // 審查：清單重新載入期間建立的草稿被舊清單移除
  it('a draft created while a list reload is pending stays in the list when the older list answers', async () => {
    const api = draftApi()
    const store = await open(api)
    const answers: ((list: ConvertedRequest[]) => void)[] = []
    api.fetchBox.mockImplementation(() => new Promise((resolve) => answers.push(resolve)))
    const reloading = store.reload()
    expect((await store.dispatch(null, { type: 'saveDraft', fields: fields() }, 5)).ok).toBe(true)
    for (const answer of answers) answer([])
    await reloading
    expect(ids(store.getSnapshot())).toEqual(['12'])
  })
})

describe('Requests in the wrong format', () => {
  it('a box with a skipped request is reported, and the next clean load clears it', async () => {
    const api = fakeApi({ 5: { mine: [request('1')] } }, () => 5)
    api.fetchBox.mockImplementationOnce(async () => Object.assign([request('1')], { skipped: 1 }))
    const store = createApiApprovalStore(api)
    store.setViewer(5)
    await flush()
    expect(ids(store.getSnapshot())).toEqual(['1'])
    expect(store.hasSkipped()).toBe(true)
    await store.reload()
    expect(store.hasSkipped()).toBe(false)
  })
})

describe('Signing in as someone else without opening approvals', () => {
  it('forgetUnless clears the previous user’s lists without loading, and a reload reads nothing until approvals is opened', async () => {
    const api = fakeApi({ 5: { mine: [request('1')] } }, () => 5)
    const store = createApiApprovalStore(api)
    store.setViewer(5)
    await flush()
    store.forgetUnless(5)
    expect(ids(store.getSnapshot())).toEqual(['1'])

    api.fetchBox.mockClear()
    store.forgetUnless(6)
    expect(store.getSnapshot()).toEqual([])
    expect(store.getViewer()).toBeNull()
    expect(store.getStatus()).toBe('idle')
    // 分頁重新顯示時不會用新登入者的憑證讀進標成上一位的清單
    await store.reload()
    expect(api.fetchBox).not.toHaveBeenCalled()
  })

  it('a reload in flight when another user signs in is discarded', async () => {
    const api = fakeApi({ 5: { mine: [request('1')] } }, () => 5)
    const store = createApiApprovalStore(api)
    store.setViewer(5)
    await flush()
    let answer: (list: ConvertedRequest[]) => void = () => {}
    api.fetchBox.mockImplementation((box: Box) => (box === 'mine' ? new Promise((resolve) => (answer = resolve)) : Promise.resolve([])))
    const reloading = store.reload()
    store.forgetUnless(6)
    answer([request('2', { applicantId: 6 })])
    await reloading
    expect(store.getSnapshot()).toEqual([])
  })

  it('signing back in as the first user after someone else loads that user’s lists again', async () => {
    const api = fakeApi({ 5: { mine: [request('1')] } }, () => 5)
    const store = createApiApprovalStore(api)
    store.setViewer(5)
    await flush()
    store.forgetUnless(6)
    api.fetchBox.mockClear()
    store.setViewer(5)
    expect(store.getStatus()).toBe('loading')
    await flush()
    expect(api.fetchBox).toHaveBeenCalledTimes(3)
    expect(ids(store.getSnapshot())).toEqual(['1'])
  })
})

describe('Reloading in order and requests opened by URL', () => {
  // 審查：同一帳號多次 reload 的回應順序
  it('of two reloads, the earlier one answering last is discarded and does not bring back a request that left the lists', async () => {
    const api = fakeApi({ 8: { pending: [request('12', { revision: 3 })] } }, () => 8)
    const store = createApiApprovalStore(api)
    store.setViewer(8)
    await flush()
    let answerFirst: (list: ConvertedRequest[]) => void = () => {}
    api.fetchBox.mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)))
    const first = store.reload()
    // 申請人在其他地方撤回後，這筆已不在 8 號的任何清單
    api.fetchBox.mockImplementation(async () => [])
    await store.reload()
    expect(store.getSnapshot()).toEqual([])
    // 較早開始的讀取帶著撤回前的內容晚到
    answerFirst([])
    await first
    expect(store.getSnapshot()).toEqual([])
  })

  // 審查：網址開啟的單筆申請重新載入時不會更新
  it('a request opened by URL is read again on reload; a 404 then removes it and reports it as not found', async () => {
    const api = fakeApi({ 5: {} }, () => 5)
    const store = createApiApprovalStore(api)
    store.setViewer(5)
    await flush()
    api.fetchRequest.mockResolvedValueOnce(request('30', { revision: 1 }))
    expect(await store.loadRequest('30')).toBe('found')

    api.fetchRequest.mockResolvedValueOnce(request('30', { revision: 2, subject: '主旨已改' }))
    await store.reload()
    expect(store.getSnapshot()).toMatchObject([{ id: '30', revision: 2, subject: '主旨已改' }])

    api.fetchRequest.mockRejectedValueOnce(new ApiError(404, 'Approval request not found'))
    await store.reload()
    expect(store.getSnapshot()).toEqual([])
    expect(store.requestStatus('30')).toBe('notFound')
  })

  it('a request opened by URL keeps the copy shown when reading it again fails for another reason', async () => {
    const api = fakeApi({ 5: {} }, () => 5)
    const store = createApiApprovalStore(api)
    store.setViewer(5)
    await flush()
    api.fetchRequest.mockResolvedValueOnce(request('30', { revision: 1 }))
    await store.loadRequest('30')
    api.fetchRequest.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    await store.reload()
    expect(store.getSnapshot()).toMatchObject([{ id: '30', revision: 1 }])
    expect(store.requestStatus('30')).toBe('found')
  })
})

describe('Reloading while an action finishes', () => {
  it('a list reload that started before an approval does not bring back the older revision', async () => {
    const older = request('12', { revision: 3 })
    let answer: (list: ConvertedRequest[]) => void = () => {}
    const api = fakeApi({ 8: { pending: [older] } }, () => 8)
    const store = createApiApprovalStore(api)
    store.setViewer(8)
    await flush()
    // 分頁重新顯示時開始重新讀取，待簽核清單回得很慢
    api.fetchBox.mockImplementation((box: Box) => (box === 'pending' ? new Promise((resolve) => (answer = resolve)) : Promise.resolve([])))
    void store.reload()
    // 這段期間主管核准成功，後端回 revision 4
    Object.assign(api, { reviewRequest: vi.fn(async () => request('12', { revision: 4, status: 'approved', currentStageIndex: null })) })
    expect((await store.dispatch('12', { type: 'approve', comment: '' }, 8, '3')).ok).toBe(true)
    // 慢的清單（核准前的內容）這時才回來
    answer([older])
    await flush()
    const shown = store.getSnapshot().find((item) => item.id === '12')!
    expect(shown.revision).toBe(4)
    expect(shown.status).toBe('approved')
  })

  // 審查（1aa7333、00c9215）：清單回傳更新的第 5 版，畫面仍停在第 4 版
  it('a list reload that answers with a later revision than the approval wins: revision 5 shows 已核准', async () => {
    const twoStages = [
      { id: 's1', name: '部門主管', approverId: 8 },
      { id: 's2', name: '財務審核', approverId: 9 },
    ]
    const api = fakeApi({ 8: { pending: [request('12', { revision: 3, stages: twoStages })] } }, () => 8)
    const store = createApiApprovalStore(api)
    store.setViewer(8)
    await flush()
    let answer: (list: ConvertedRequest[]) => void = () => {}
    api.fetchBox.mockImplementation((box: Box) => (box === 'reviewed' ? new Promise((resolve) => (answer = resolve)) : Promise.resolve([])))
    const reloading = store.reload()
    Object.assign(api, { reviewRequest: vi.fn(async () => request('12', { revision: 4, stages: twoStages, currentStageIndex: 1 })) })
    expect((await store.dispatch('12', { type: 'approve', comment: '' }, 8, '3')).ok).toBe(true)
    // 第二關也核准了：已簽核清單回第 5 版
    answer([request('12', { revision: 5, stages: twoStages, status: 'approved', currentStageIndex: null })])
    await reloading
    const shown = store.getSnapshot().find((item) => item.id === '12')!
    expect(shown.revision).toBe(5)
    expect(shown.status).toBe('approved')
  })

  it('a list reload of the same revision does not replace attachments saved while it was pending', async () => {
    const draft = request('12', { revision: 3, status: 'draft', currentStageIndex: null, applicantId: 5, attachments: [] })
    const api = fakeApi({ 5: { mine: [draft] } }, () => 5)
    Object.assign(api, {
      fetchRequest: vi.fn(async () => draft),
      uploadAttachment: vi.fn(async () => ({ id: '41', name: 'a.pdf', mimeType: 'application/pdf', size: 4 })),
    })
    const store = createApiApprovalStore(api, { fileOf: () => new File(['%PDF'], 'a.pdf', { type: 'application/pdf' }), release: () => {} })
    store.setViewer(5)
    await flush()
    let answer: (list: ConvertedRequest[]) => void = () => {}
    api.fetchBox.mockImplementation((box: Box) => (box === 'mine' ? new Promise((resolve) => (answer = resolve)) : Promise.resolve([])))
    const reloading = store.reload()
    const current = store.getSnapshot()[0]
    const saved = await store.dispatch(
      '12',
      {
        type: 'saveDraft',
        fields: {
          formType: 'purchase',
          subject: current.subject,
          description: current.description,
          stages: current.stages,
          attachments: [{ id: 'local', name: 'a.pdf', mimeType: 'application/pdf', size: 4 }],
        },
        knownAttachmentIds: [],
      },
      5,
      '3',
    )
    expect(saved.ok).toBe(true)
    // 讀取開始時的清單（第 3 版、還沒有附件）這時才回來
    answer([draft])
    await reloading
    expect(
      store
        .getSnapshot()
        .find((item) => item.id === '12')
        ?.attachments.map((item) => item.id),
    ).toEqual(['41'])
  })
})
