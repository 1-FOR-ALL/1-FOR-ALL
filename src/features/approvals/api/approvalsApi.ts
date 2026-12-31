import { authorizedRequest, userOfEmployee } from '../../../auth/authApi'
import { ApiError } from '../../../lib/api/client'
import type { User } from '../../../types'
import { ATTACHMENT_RULE_MESSAGE } from '../domain/attachments'
import { limitMessages } from '../domain/limits'
import type { Attachment, FormType, Stage, WorkflowError, WorkflowErrorField } from '../domain/types'
import { messages } from '../domain/workflow'
import { STALE_MESSAGE } from '../store/approvalStore'
import { toApprovalRequest, type ApprovalRequestDto, type ConvertedRequest } from './approvalDto'

/** 後端的文件簽核 API（/api/approvals）與通訊錄（/api/directory）；全部經由 authorizedRequest 帶上登入憑證 */

/** mine 我的申請、pending 待我簽核、reviewed 我簽過的 */
export type Box = 'mine' | 'pending' | 'reviewed'

const formatError = () => new ApiError(0, '伺服器回應的格式不正確')
const path = (id: string, rest = '') => `/api/approvals/${encodeURIComponent(id)}${rest}`

/** 一份清單；skipped 是格式不正確、略過沒放進清單的筆數 */
export type BoxList = ConvertedRequest[] & { skipped?: number }

/**
 * 讀取一份清單。單筆格式不正確時略過那一筆、其他照常顯示（記在 skipped），不讓一筆壞資料擋住整份清單；
 * 回應本身不是陣列時整份失敗
 */
export async function fetchBox(box: Box): Promise<BoxList> {
  const data = await authorizedRequest<unknown>(`/api/approvals?box=${box}`)
  if (!Array.isArray(data)) throw formatError()
  const list: ConvertedRequest[] = []
  let skipped = 0
  for (const item of data) {
    try {
      list.push(toApprovalRequest(item as ApprovalRequestDto))
    } catch {
      skipped++
    }
  }
  return Object.assign(list, { skipped })
}

export async function fetchRequest(id: string): Promise<ConvertedRequest> {
  return toApprovalRequest(await authorizedRequest<ApprovalRequestDto>(path(id)))
}

/** 建立或修改草稿時送出的欄位；關卡依陣列順序成為第 1、2…關 */
export interface DraftBody {
  formType: FormType
  subject: string
  description: string
  stages: Stage[]
}

const stagesBody = (stages: Stage[]) => stages.map((stage) => ({ name: stage.name, approver_id: stage.approverId }))

function draftBody(fields: Partial<DraftBody>): Record<string, unknown> {
  const body: Record<string, unknown> = {}
  if (fields.formType !== undefined) body.form_type = fields.formType
  if (fields.subject !== undefined) body.subject = fields.subject
  if (fields.description !== undefined) body.description = fields.description
  if (fields.stages !== undefined) body.stages = stagesBody(fields.stages)
  return body
}

/** POST /api/approvals：建立草稿（直接送出也是先建立草稿，再呼叫 submitRequest） */
export async function createDraft(fields: DraftBody): Promise<ConvertedRequest> {
  return toApprovalRequest(await authorizedRequest<ApprovalRequestDto>('/api/approvals', { method: 'POST', body: draftBody(fields) }))
}

/** PATCH /api/approvals/:id：修改草稿或被退回的申請，只送有改的欄位 */
export async function updateDraft(id: string, revision: number, changes: Partial<DraftBody>): Promise<ConvertedRequest> {
  return toApprovalRequest(
    await authorizedRequest<ApprovalRequestDto>(path(id), { method: 'PATCH', body: { ...draftBody(changes), revision } }),
  )
}

/**
 * PUT /api/approvals/:id/submit：送出草稿或重送被退回的申請。
 * attachmentIds 是申請人確認要送出的附件；後端核對後和目前的附件不同時回 409 ATTACHMENTS_CHANGED、不送出。
 * 沒有附件時也要帶空陣列，後端才會核對
 */
export async function submitRequest(id: string, revision: number, attachmentIds: readonly string[]): Promise<ConvertedRequest> {
  return toApprovalRequest(
    await authorizedRequest<ApprovalRequestDto>(path(id, '/submit'), {
      method: 'PUT',
      body: { revision, attachment_ids: [...attachmentIds] },
    }),
  )
}

export interface Review {
  action: 'approve' | 'return' | 'reject'
  comment: string
  notifyApplicant: boolean
}

/** PUT /api/approvals/:id/review：目前關卡的簽核人核准、退回或駁回 */
export async function reviewRequest(id: string, revision: number, review: Review): Promise<ConvertedRequest> {
  return toApprovalRequest(
    await authorizedRequest<ApprovalRequestDto>(path(id, '/review'), {
      method: 'PUT',
      body: { revision, action: review.action, comment: review.comment, notify_applicant: review.notifyApplicant },
    }),
  )
}

/** PUT /api/approvals/:id/withdraw：申請人撤回簽核中或被退回的申請 */
export async function withdrawRequest(id: string, revision: number): Promise<ConvertedRequest> {
  return toApprovalRequest(await authorizedRequest<ApprovalRequestDto>(path(id, '/withdraw'), { method: 'PUT', body: { revision } }))
}

/** GET /api/approvals/pending-count：待我簽核的筆數 */
export async function fetchPendingCount(): Promise<number> {
  const data = await authorizedRequest<{ count?: unknown }>('/api/approvals/pending-count')
  const count = data?.count
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) throw formatError()
  return count
}

/** POST /api/approvals/:id/attachments：上傳一個附件（multipart，欄位名稱 file） */
export async function uploadAttachment(id: string, file: File): Promise<Attachment> {
  const form = new FormData()
  form.append('file', file)
  const data = await authorizedRequest<Record<string, unknown>>(path(id, '/attachments'), { method: 'POST', body: form })
  const size = Number(data?.file_size)
  if (typeof data?.id !== 'string' || typeof data.file_name !== 'string' || typeof data.mime_type !== 'string' || !Number.isFinite(size)) {
    throw formatError()
  }
  return { id: data.id, name: data.file_name, mimeType: data.mime_type, size }
}

/** DELETE /api/approvals/:id/attachments/:attachmentId */
export async function deleteAttachment(id: string, attachmentId: string): Promise<void> {
  await authorizedRequest<void>(path(id, `/attachments/${encodeURIComponent(attachmentId)}`), { method: 'DELETE' })
}

/** GET …/download：短時效的下載網址，每次下載都重新取得，不保存 */
export async function attachmentDownloadUrl(id: string, attachmentId: string): Promise<string> {
  const data = await authorizedRequest<{ url?: unknown }>(path(id, `/attachments/${encodeURIComponent(attachmentId)}/download`))
  if (typeof data?.url !== 'string' || !/^https?:\/\//.test(data.url)) throw formatError()
  return data.url
}

/** GET /api/directory：所有登入者都能讀的通訊錄（只有啟用中的帳號），換算成前端的 User */
export async function fetchDirectory(): Promise<User[]> {
  const data = await authorizedRequest<unknown>('/api/directory')
  if (!Array.isArray(data)) throw formatError()
  return data.map((item) => {
    const entry = item as Record<string, unknown>
    if (typeof entry?.id !== 'string' || typeof entry.name !== 'string' || typeof entry.job_grade !== 'string') throw formatError()
    // 角色與部門的換算和登入時相同（職等 admin、manager 以外是一般員工，不認得的部門視為沒有部門）
    return userOfEmployee({
      id: entry.id,
      employee_no: String(entry.employee_no ?? ''),
      name: entry.name,
      job_title: null,
      department_id: null,
      department: typeof entry.department === 'string' ? entry.department : null,
      job_grade_id: '',
      job_grade: entry.job_grade,
      email: null,
      account_status: null,
      created_at: '',
    })
  })
}

/**
 * 失敗的分類，store 依此決定後續處理：
 * stale：版本不同，補讀最新申請；changed：狀態已改變或沒有權限，補讀最新申請；
 * attachmentsChanged：送出時後端核對附件，和申請人確認的不同，補讀最新申請；
 * notFound：申請不存在或看不到；signedOut：401，交給共用的登入處理；other：其他。
 */
export type FailureKind = 'stale' | 'changed' | 'attachmentsChanged' | 'notFound' | 'signedOut' | 'other'

export interface ApiFailure {
  kind: FailureKind
  /** 顯示給使用者的錯誤；401 時 message 為空字串，不另外顯示 */
  error: WorkflowError
  /** 「已存成草稿，尚未送出：<原因>」用的簡短原因 */
  reason: string
}

export const CHANGED_MESSAGE = '這筆申請的狀態已改變，請確認最新內容後再操作'
/**
 * 送出時後端回報附件不同（409 ATTACHMENTS_CHANGED）。store 收到後會補讀申請，改列出哪些附件不同，
 * 補讀失敗時用補讀的錯誤，所以這段文字只在沒有經過 store 時顯示
 */
export const ATTACHMENTS_CHANGED_MESSAGE = '附件已在其他地方異動，請重新載入確認附件後再操作'
export const INVALID_APPROVER_MESSAGE = '簽核人帳號已停用或不符合資格，請重新選擇'
export const NETWORK_MESSAGE = '無法連線到伺服器，這次的操作沒有送出，請稍後再試'
export const NOT_FOUND_MESSAGE = '找不到此申請'
export const FAILED_MESSAGE = '操作失敗，請稍後再試'
const FORMAT_MESSAGE = '伺服器回應的格式不正確'

/** 後端送出時檢查的缺漏欄位 → 前端的欄位與訊息 */
const requiredMessages: Partial<Record<string, [WorkflowErrorField, string]>> = {
  subject: ['subject', messages.subjectRequired],
  description: ['description', messages.descriptionRequired],
  stages: ['stages', messages.stagesRequired],
}

const simple = (kind: FailureKind, message: string, reason = message, field?: WorkflowErrorField): ApiFailure => ({
  kind,
  error: field ? { message, field } : { message },
  reason,
})

/** 把 API 呼叫丟出的錯誤轉成畫面要顯示的訊息（對照表見 approval-backend 規格的 Backend error messages） */
export function failureOf(error: unknown): ApiFailure {
  if (!(error instanceof ApiError)) return simple('other', FAILED_MESSAGE)
  if (error.status === 401) return simple('signedOut', '', '')
  if (error.status === 0) {
    return error.message === FORMAT_MESSAGE ? simple('other', FORMAT_MESSAGE) : simple('other', NETWORK_MESSAGE, '無法連線到伺服器')
  }
  switch (error.code) {
    case 'STALE_DATA':
      return simple('stale', STALE_MESSAGE)
    case 'INVALID_STATUS':
    case 'NOT_CURRENT_APPROVER':
    case 'NOT_APPLICANT':
      return simple('changed', CHANGED_MESSAGE)
    case 'ATTACHMENTS_CHANGED':
      return simple('attachmentsChanged', ATTACHMENTS_CHANGED_MESSAGE)
    case 'TOO_MANY_ATTACHMENTS':
      return simple('other', limitMessages.attachments, limitMessages.attachments, 'attachments')
    case 'UNSUPPORTED_FILE_TYPE':
    case 'FILE_TOO_LARGE':
      return simple('other', ATTACHMENT_RULE_MESSAGE, ATTACHMENT_RULE_MESSAGE, 'attachments')
    case 'INVALID_APPROVER': {
      const ids = Array.isArray(error.data?.employee_ids) ? error.data.employee_ids.map(Number).filter(Number.isSafeInteger) : []
      return {
        kind: 'other',
        error: { message: INVALID_APPROVER_MESSAGE, field: 'stages', invalidApproverIds: ids },
        reason: INVALID_APPROVER_MESSAGE,
      }
    }
    case 'INCOMPLETE': {
      const listed = Array.isArray(error.data?.fields) ? error.data.fields : []
      const fieldErrors: Partial<Record<WorkflowErrorField, string>> = {}
      for (const name of listed) {
        const known = typeof name === 'string' ? requiredMessages[name] : undefined
        if (known) fieldErrors[known[0]] = known[1]
      }
      const [first] = Object.entries(fieldErrors) as [WorkflowErrorField, string][]
      if (!first) return simple('other', FAILED_MESSAGE)
      return { kind: 'other', error: { message: first[1], field: first[0], fieldErrors }, reason: first[1] }
    }
  }
  if (error.status === 404) return simple('notFound', NOT_FOUND_MESSAGE)
  return simple('other', FAILED_MESSAGE)
}
