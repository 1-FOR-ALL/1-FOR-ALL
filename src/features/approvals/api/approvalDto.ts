import { ApiError } from '../../../lib/api/client'
import { formTypes, type ApprovalRequest, type Attachment, type FormType, type HistoryEntry, type Stage } from '../domain/types'
import { isApprovalRequest } from '../store/validateRequests'

/**
 * 後端回傳的申請（GET /api/approvals、/api/approvals/:id 與各異動的回應）。
 * bigint 的 id 以字串回傳；revision 每次異動加 1，異動時要帶上畫面看到的值。
 */
export interface ApprovalRequestDto {
  id: string
  revision: number
  /** SF-YYYYMMDD-NNN；草稿為 null */
  number: string | null
  form_type: string
  subject: string
  description: string
  status: string
  applicant_id: string
  applicant_name: string
  /** 從 0 起算；只有簽核中才有值 */
  current_stage_index: number | null
  stages: { id: string; name: string; approver_id: string; approver_name: string }[]
  attachments: { id: string; file_name: string; mime_type: string; file_size: number }[]
  history: {
    id: string
    action: string
    actor_id: string
    actor_name: string
    at: string
    /** 從 0 起算；和關卡無關的動作（送出、重送）為 null */
    stage_index: number | null
    stage_name: string | null
    comment: string | null
    notify_applicant: boolean
  }[]
  can_review: boolean
  submitted_at: string | null
  finished_at: string | null
  created_at: string
  updated_at: string
}

/** 轉換結果：申請本身，以及回應裡的人員姓名（員工 id → 姓名），停用帳號不在通訊錄時用來顯示姓名 */
export interface ConvertedRequest {
  request: ApprovalRequest
  names: [number, string][]
}

const formatError = () => new ApiError(0, '伺服器回應的格式不正確')

type Fields = Record<string, unknown>

function record(value: unknown): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw formatError()
  return value as Fields
}

function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw formatError()
  return value
}

function text(value: unknown): string {
  if (typeof value !== 'string') throw formatError()
  return value
}

/** 後端的 bigint id（字串）→ 前端的人員 id（正整數） */
function personId(value: unknown): number {
  const id = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN
  if (!Number.isSafeInteger(id) || id <= 0) throw formatError()
  return id
}

/** 時間統一成 ISO 8601（UTC），排序與比較時格式一致；json_agg 產生的時間帶時區偏移，例如 +08:00 */
function isoTime(value: unknown): string {
  const time = new Date(text(value)).getTime()
  if (Number.isNaN(time)) throw formatError()
  return new Date(time).toISOString()
}

function nullable<T>(value: unknown, convert: (value: unknown) => T): T | null {
  return value === null ? null : convert(value)
}

/** 後端申請 → 前端的 ApprovalRequest；缺欄位或型別不對時丟出 ApiError(0, '伺服器回應的格式不正確') */
export function toApprovalRequest(dto: ApprovalRequestDto): ConvertedRequest {
  const raw = record(dto)
  const names = new Map<number, string>()
  const remember = (id: number, name: unknown) => {
    if (typeof name === 'string' && name) names.set(id, name)
  }

  if (typeof raw.revision !== 'number' || !Number.isSafeInteger(raw.revision) || raw.revision <= 0) throw formatError()
  // 文件簽核不再接受請假申請，後端也不會有；不認得的類型視為格式錯誤
  if (!formTypes.includes(raw.form_type as FormType)) throw formatError()

  const applicantId = personId(raw.applicant_id)
  remember(applicantId, raw.applicant_name)

  const stages = list(raw.stages).map((item): Stage => {
    const stage = record(item)
    const approverId = personId(stage.approver_id)
    remember(approverId, stage.approver_name)
    return { id: text(stage.id), name: text(stage.name), approverId }
  })

  const attachments = list(raw.attachments).map((item): Attachment => {
    const file = record(item)
    const size = Number(file.file_size)
    if (!Number.isFinite(size) || size < 0) throw formatError()
    return { id: text(file.id), name: text(file.file_name), mimeType: text(file.mime_type), size }
  })

  const history = list(raw.history).map((item): HistoryEntry => {
    const entry = record(item)
    const actorId = personId(entry.actor_id)
    remember(actorId, entry.actor_name)
    const result = { id: text(entry.id), action: entry.action, actorId, at: isoTime(entry.at) } as HistoryEntry
    if (entry.stage_index !== null && entry.stage_index !== undefined) result.stageIndex = entry.stage_index as number
    if (entry.stage_name !== null && entry.stage_name !== undefined) result.stageName = text(entry.stage_name)
    if (typeof entry.comment === 'string' && entry.comment) result.comment = entry.comment
    // 是否通知申請人只對退回、駁回有意義（和前端套用動作時的紀錄一致）
    if (result.action === 'return' || result.action === 'reject') result.notifyApplicant = entry.notify_applicant === true
    return result
  })

  const request: ApprovalRequest = {
    id: text(raw.id),
    revision: raw.revision,
    number: nullable(raw.number, text),
    applicantId,
    formType: raw.form_type as FormType,
    subject: text(raw.subject),
    description: text(raw.description),
    attachments,
    stages,
    status: raw.status as ApprovalRequest['status'],
    currentStageIndex: raw.current_stage_index === undefined ? null : (raw.current_stage_index as number | null),
    submittedAt: nullable(raw.submitted_at, isoTime),
    updatedAt: isoTime(raw.updated_at),
    history,
  }
  // 狀態、關卡索引、歷程動作等其餘規則沿用本機資料的檢查（例如簽核中的關卡索引必須指到存在的關卡）
  if (!isApprovalRequest(request)) throw formatError()
  return { request, names: [...names] }
}
