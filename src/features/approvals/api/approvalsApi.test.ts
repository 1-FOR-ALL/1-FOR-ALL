// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetApiSessionInPage, writeApiSession } from '../../../auth/apiSession'
import { ApiError } from '../../../lib/api/client'
import {
  attachmentDownloadUrl,
  createDraft,
  deleteAttachment,
  failureOf,
  fetchBox,
  fetchDirectory,
  fetchPendingCount,
  fetchRequest,
  reviewRequest,
  submitRequest,
  updateDraft,
  uploadAttachment,
  withdrawRequest,
} from './approvalsApi'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const fetchMock = vi.fn<typeof fetch>()

/** 後端申請（草稿），欄位照後端 COLUMNS 的輸出 */
const draftDto = {
  id: '12',
  revision: 1,
  number: null,
  form_type: 'purchase',
  subject: '採購',
  description: '說明',
  status: 'draft',
  applicant_id: '5',
  applicant_name: '王小明',
  current_stage_index: null,
  stages: [{ id: '31', name: '部門主管', approver_id: '8', approver_name: '陳志豪' }],
  attachments: [],
  history: [],
  can_review: false,
  submitted_at: null,
  finished_at: null,
  created_at: '2026-12-29T01:00:00.000Z',
  updated_at: '2026-12-29T01:00:00.000Z',
}

beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  vi.stubGlobal('fetch', fetchMock)
  localStorage.clear()
  forgetApiSessionInPage()
  writeApiSession({ token: 'tok', expiresAt: Date.now() + 60_000, user: { id: 5, name: '王小明', role: 'employee', department: 'sales' } })
})

afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

function sent(index = 0) {
  const [url, init] = fetchMock.mock.calls[index]
  const body = init?.body
  return {
    url,
    method: init?.method,
    body: typeof body === 'string' ? JSON.parse(body) : body,
    headers: init?.headers as Record<string, string>,
  }
}

describe('Approval actions call the backend: request shapes', () => {
  it('fetchBox reads one box and converts every request', async () => {
    fetchMock.mockResolvedValue(json(200, { message: 'ok', data: [draftDto] }))
    const result = await fetchBox('pending')
    expect(sent()).toMatchObject({ url: 'https://api.test/api/approvals?box=pending', method: 'GET' })
    expect(sent().headers.Authorization).toBe('Bearer tok')
    expect(result.map((item) => item.request.id)).toEqual(['12'])
  })

  // 審查：fetchBox 只要有一筆格式不符就整份清單失敗
  it('fetchBox skips a request in the wrong format, keeps the others and counts the skipped one', async () => {
    fetchMock.mockResolvedValue(
      json(200, { message: 'ok', data: [draftDto, { ...draftDto, id: '13', revision: 'x' }, { ...draftDto, id: '14' }] }),
    )
    const result = await fetchBox('mine')
    expect(result.map((item) => item.request.id)).toEqual(['12', '14'])
    expect(result.skipped).toBe(1)
  })

  it('fetchBox fails when the response is not a list', async () => {
    fetchMock.mockResolvedValue(json(200, { message: 'ok', data: { id: '12' } }))
    await expect(fetchBox('mine')).rejects.toMatchObject({ status: 0, message: '伺服器回應的格式不正確' })
  })

  it('fetchRequest reads one request by id', async () => {
    fetchMock.mockResolvedValue(json(200, { message: 'ok', data: draftDto }))
    const { request } = await fetchRequest('12')
    expect(sent()).toMatchObject({ url: 'https://api.test/api/approvals/12', method: 'GET' })
    expect(request.revision).toBe(1)
  })

  it('createDraft posts form_type, subject, description and stages in order', async () => {
    fetchMock.mockResolvedValue(json(201, { message: 'ok', data: draftDto }))
    await createDraft({
      formType: 'purchase',
      subject: '採購',
      description: '說明',
      stages: [
        { id: 'x', name: '部門主管', approverId: 8 },
        { id: 'y', name: '財務審核', approverId: 3 },
      ],
    })
    expect(sent()).toMatchObject({
      url: 'https://api.test/api/approvals',
      method: 'POST',
      body: {
        form_type: 'purchase',
        subject: '採購',
        description: '說明',
        stages: [
          { name: '部門主管', approver_id: 8 },
          { name: '財務審核', approver_id: 3 },
        ],
      },
    })
  })

  it('updateDraft patches only the given fields with the revision', async () => {
    fetchMock.mockResolvedValue(json(200, { message: 'ok', data: draftDto }))
    await updateDraft('12', 3, { subject: '新主旨' })
    expect(sent()).toMatchObject({ url: 'https://api.test/api/approvals/12', method: 'PATCH', body: { subject: '新主旨', revision: 3 } })
    expect(Object.keys(sent().body).sort()).toEqual(['revision', 'subject'])
  })

  it('submitRequest, reviewRequest and withdrawRequest send PUT with the revision', async () => {
    fetchMock.mockImplementation(async () => json(200, { message: 'ok', data: draftDto }))
    await submitRequest('12', 2, ['41', '42'])
    await reviewRequest('12', 3, { action: 'return', comment: '請補件', notifyApplicant: true })
    await withdrawRequest('12', 4)
    expect(sent(0)).toMatchObject({
      url: 'https://api.test/api/approvals/12/submit',
      method: 'PUT',
      body: { revision: 2, attachment_ids: ['41', '42'] },
    })
    expect(sent(1)).toMatchObject({
      url: 'https://api.test/api/approvals/12/review',
      method: 'PUT',
      body: { revision: 3, action: 'return', comment: '請補件', notify_applicant: true },
    })
    expect(sent(2)).toMatchObject({ url: 'https://api.test/api/approvals/12/withdraw', method: 'PUT', body: { revision: 4 } })
  })

  it('fetchPendingCount returns count', async () => {
    fetchMock.mockResolvedValue(json(200, { message: 'ok', data: { count: 3 } }))
    expect(await fetchPendingCount()).toBe(3)
    expect(sent()).toMatchObject({ url: 'https://api.test/api/approvals/pending-count', method: 'GET' })
  })

  it('uploadAttachment sends multipart form data with the field file', async () => {
    fetchMock.mockResolvedValue(
      json(201, { message: 'ok', data: { id: '41', file_name: 'a.pdf', mime_type: 'application/pdf', file_size: 4 } }),
    )
    const file = new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })
    const attachment = await uploadAttachment('12', file)
    const { url, method, body, headers } = sent()
    expect({ url, method }).toEqual({ url: 'https://api.test/api/approvals/12/attachments', method: 'POST' })
    expect(body).toBeInstanceOf(FormData)
    expect((body as FormData).get('file')).toBeInstanceOf(File)
    expect(headers['Content-Type']).toBeUndefined()
    expect(attachment).toEqual({ id: '41', name: 'a.pdf', mimeType: 'application/pdf', size: 4 })
  })

  it('deleteAttachment and attachmentDownloadUrl use the attachment id', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    fetchMock.mockResolvedValueOnce(json(200, { message: 'ok', data: { url: 'https://files.test/a.pdf?sig=1', expires_in: 300 } }))
    await deleteAttachment('12', '41')
    expect(await attachmentDownloadUrl('12', '41')).toBe('https://files.test/a.pdf?sig=1')
    expect(sent(0)).toMatchObject({ url: 'https://api.test/api/approvals/12/attachments/41', method: 'DELETE' })
    expect(sent(1)).toMatchObject({ url: 'https://api.test/api/approvals/12/attachments/41/download', method: 'GET' })
  })

  it('fetchDirectory converts entries like a signed-in user', async () => {
    fetchMock.mockResolvedValue(
      json(200, {
        message: 'ok',
        data: [
          {
            id: '8',
            employee_no: 'E008',
            name: '陳志豪',
            email: 'a@x',
            avatar_url: null,
            job_grade: 'manager',
            department_id: '3',
            department: 'sales',
          },
          {
            id: '1',
            employee_no: 'E001',
            name: '管理員',
            email: 'b@x',
            avatar_url: null,
            job_grade: 'admin',
            department_id: null,
            department: null,
          },
          {
            id: '9',
            employee_no: 'E009',
            name: '王小明',
            email: 'c@x',
            avatar_url: null,
            job_grade: 'staff',
            department_id: '9',
            department: 'legal',
          },
        ],
      }),
    )
    expect(await fetchDirectory()).toEqual([
      { id: 8, name: '陳志豪', role: 'manager', department: 'sales' },
      { id: 1, name: '管理員', role: 'admin', department: null },
      { id: 9, name: '王小明', role: 'employee', department: null },
    ])
    expect(sent()).toMatchObject({ url: 'https://api.test/api/directory', method: 'GET' })
  })
})

describe('Backend error messages', () => {
  const apiError = (status: number, code?: string, data?: Record<string, unknown>) =>
    new ApiError(status, 'backend message', code, [], data)

  // spectra-scenario: approval-backend / A disabled approver blocks submit
  it('INVALID_APPROVER marks the stages and lists the approver ids', () => {
    expect(failureOf(apiError(400, 'INVALID_APPROVER', { employee_ids: ['8'] }))).toMatchObject({
      kind: 'other',
      error: { message: '簽核人帳號已停用或不符合資格，請重新選擇', field: 'stages', invalidApproverIds: [8] },
    })
  })

  it('INCOMPLETE shows the required message under each listed field', () => {
    expect(failureOf(apiError(400, 'INCOMPLETE', { fields: ['subject', 'stages'] })).error).toEqual({
      message: '請填寫主旨',
      field: 'subject',
      fieldErrors: { subject: '請填寫主旨', stages: '請至少新增一個簽核關卡' },
    })
  })

  // spectra-scenario: approval-backend / Server cannot be reached while rejecting
  it.each([
    [apiError(409, 'STALE_DATA'), 'stale', '這筆申請已在其他分頁更新，這次的操作沒有送出，請確認最新內容後再操作'],
    [apiError(409, 'INVALID_STATUS'), 'changed', '這筆申請的狀態已改變，請確認最新內容後再操作'],
    [apiError(403, 'NOT_CURRENT_APPROVER'), 'changed', '這筆申請的狀態已改變，請確認最新內容後再操作'],
    [apiError(403, 'NOT_APPLICANT'), 'changed', '這筆申請的狀態已改變，請確認最新內容後再操作'],
    [apiError(409, 'ATTACHMENTS_CHANGED'), 'attachmentsChanged', '附件已在其他地方異動，請重新載入確認附件後再操作'],
    [apiError(409, 'TOO_MANY_ATTACHMENTS'), 'other', '每筆申請最多 10 個附件'],
    [apiError(415, 'UNSUPPORTED_FILE_TYPE'), 'other', '僅接受 PDF / JPG / PNG，單檔 10MB 以內'],
    [apiError(413, 'FILE_TOO_LARGE'), 'other', '僅接受 PDF / JPG / PNG，單檔 10MB 以內'],
    [apiError(404), 'notFound', '找不到此申請'],
    [new ApiError(0, '無法連線到伺服器'), 'other', '無法連線到伺服器，這次的操作沒有送出，請稍後再試'],
    [new ApiError(0, '伺服器沒有回應'), 'other', '無法連線到伺服器，這次的操作沒有送出，請稍後再試'],
    [new ApiError(0, '伺服器回應的格式不正確'), 'other', '伺服器回應的格式不正確'],
    [apiError(500), 'other', '操作失敗，請稍後再試'],
    [new Error('boom'), 'other', '操作失敗，請稍後再試'],
  ] as const)('%#: %s → %s', (error, kind, message) => {
    expect(failureOf(error)).toMatchObject({ kind, error: { message } })
  })

  it('a dropped connection gives the short reason 無法連線到伺服器 for the saved-draft message', () => {
    expect(failureOf(new ApiError(0, '無法連線到伺服器')).reason).toBe('無法連線到伺服器')
  })

  it('401 is left to the shared sign-in handling and shows no approval message', () => {
    expect(failureOf(apiError(401))).toMatchObject({ kind: 'signedOut', error: { message: '' } })
  })
})
