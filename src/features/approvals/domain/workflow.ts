import { validateAttachmentFile } from './attachments'
import { commentLimitError, fieldLimitError } from './limits'
import { nextRequestNumber } from './numbering'
import { isReadOnlyLegacy } from './selectors'
import type {
  ApprovalRequest,
  DraftFields,
  FormType,
  HistoryEntry,
  RequestStatus,
  WorkflowAction,
  WorkflowError,
  WorkflowResult,
} from './types'

export const messages = {
  notAllowed: '此申請目前的狀態無法執行這個動作',
  notAuthorized: '您沒有權限執行這個動作',
  formTypeRequired: '請選擇表單類型',
  subjectRequired: '請填寫主旨',
  descriptionRequired: '請填寫內容說明',
  stagesRequired: '請至少新增一個簽核關卡',
  returnReasonRequired: '請填寫退回原因',
  rejectReasonRequired: '請填寫駁回原因',
  legacyReadOnly: '請假已改由出缺勤模組處理，這筆舊的請假申請只能檢視',
} as const

/** applyAction 需要的外部資訊；由 store 提供，測試可固定 */
export interface WorkflowContext {
  now: Date
  /** 目前所有申請的編號，用來產生下一個編號 */
  existingNumbers: readonly (string | null)[]
  makeId: () => string
}

/** 每個動作允許的目前狀態；null 代表尚未建立的新申請 */
const allowedFrom: Record<WorkflowAction['type'], readonly (RequestStatus | null)[]> = {
  saveDraft: [null, 'draft'],
  submit: [null, 'draft'],
  approve: ['in_review'],
  return: ['in_review'],
  reject: ['in_review'],
  resubmit: ['returned'],
  withdraw: ['in_review', 'returned'],
}

const applicantActions: readonly WorkflowAction['type'][] = ['saveDraft', 'submit', 'resubmit', 'withdraw']

function fail(message: string, field?: WorkflowError['field']): WorkflowResult {
  return { ok: false, error: field ? { message, field } : { message } }
}

/** 送出／重送前的欄位檢查 */
function validateForSubmit(fields: DraftFields): WorkflowError | null {
  if (!fields.formType) return { message: messages.formTypeRequired, field: 'formType' }
  if (!fields.subject.trim()) return { message: messages.subjectRequired, field: 'subject' }
  if (!fields.description.trim()) return { message: messages.descriptionRequired, field: 'description' }
  for (const attachment of fields.attachments) {
    const error = validateAttachmentFile({ name: attachment.name, type: attachment.mimeType, size: attachment.size })
    if (error) return { message: error }
  }
  if (fields.stages.length === 0) return { message: messages.stagesRequired, field: 'stages' }
  return fieldLimitError(fields)
}

function withFields(
  base: ApprovalRequest | null,
  fields: DraftFields,
  formType: FormType,
  actorId: number,
  ctx: WorkflowContext,
): ApprovalRequest {
  const at = ctx.now.toISOString()
  return {
    id: base?.id ?? ctx.makeId(),
    number: base?.number ?? null,
    applicantId: base?.applicantId ?? actorId,
    formType,
    subject: fields.subject.trim(),
    description: fields.description.trim(),
    attachments: fields.attachments,
    stages: fields.stages,
    status: base?.status ?? 'draft',
    currentStageIndex: base?.currentStageIndex ?? null,
    submittedAt: base?.submittedAt ?? null,
    updatedAt: at,
    history: base?.history ?? [],
  }
}

function entry(
  ctx: WorkflowContext,
  action: HistoryEntry['action'],
  actorId: number,
  extra: Partial<Pick<HistoryEntry, 'stageIndex' | 'stageName' | 'comment' | 'notifyApplicant'>> = {},
): HistoryEntry {
  const result: HistoryEntry = { id: ctx.makeId(), action, actorId, at: ctx.now.toISOString() }
  if (extra.stageIndex !== undefined) result.stageIndex = extra.stageIndex
  if (extra.stageName !== undefined) result.stageName = extra.stageName
  if (extra.comment) result.comment = extra.comment
  if (extra.notifyApplicant !== undefined) result.notifyApplicant = extra.notifyApplicant
  return result
}

/**
 * 對申請套用一個動作，回傳新的申請或錯誤，不修改傳入的物件。
 * request 為 null 代表建立新申請（只接受 saveDraft、submit）。
 */
export function applyAction(
  request: ApprovalRequest | null,
  action: WorkflowAction,
  actorId: number,
  ctx: WorkflowContext,
): WorkflowResult {
  if (request && isReadOnlyLegacy(request)) return fail(messages.legacyReadOnly)
  const status = request?.status ?? null
  if (!allowedFrom[action.type].includes(status)) return fail(messages.notAllowed)

  if (applicantActions.includes(action.type)) {
    if (request && request.applicantId !== actorId) return fail(messages.notAuthorized)
  } else {
    const stage = request && request.currentStageIndex !== null ? request.stages[request.currentStageIndex] : undefined
    if (!stage || stage.approverId !== actorId) return fail(messages.notAuthorized)
  }

  const at = ctx.now.toISOString()

  if (action.type === 'approve' || action.type === 'return' || action.type === 'reject') {
    const limitError = commentLimitError(action.comment)
    if (limitError) return { ok: false, error: limitError }
  }

  switch (action.type) {
    case 'saveDraft': {
      if (!action.fields.formType) return fail(messages.formTypeRequired, 'formType')
      const limitError = fieldLimitError(action.fields)
      if (limitError) return { ok: false, error: limitError }
      return { ok: true, request: withFields(request, action.fields, action.fields.formType, actorId, ctx) }
    }

    case 'submit':
    case 'resubmit': {
      const error = validateForSubmit(action.fields)
      if (error) return { ok: false, error }
      const next = withFields(request, action.fields, action.fields.formType!, actorId, ctx)
      next.status = 'in_review'
      next.currentStageIndex = 0
      next.number = next.number ?? nextRequestNumber(ctx.existingNumbers, ctx.now)
      next.submittedAt = next.submittedAt ?? at
      next.history = [...next.history, entry(ctx, action.type, actorId)]
      return { ok: true, request: next }
    }

    case 'approve': {
      const current = request!
      const stageIndex = current.currentStageIndex!
      const isLast = stageIndex === current.stages.length - 1
      return {
        ok: true,
        request: {
          ...current,
          status: isLast ? 'approved' : 'in_review',
          currentStageIndex: isLast ? null : stageIndex + 1,
          updatedAt: at,
          history: [
            ...current.history,
            entry(ctx, 'approve', actorId, { stageIndex, stageName: current.stages[stageIndex].name, comment: action.comment.trim() }),
          ],
        },
      }
    }

    case 'return':
    case 'reject': {
      const comment = action.comment.trim()
      if (!comment) {
        return fail(action.type === 'return' ? messages.returnReasonRequired : messages.rejectReasonRequired, 'comment')
      }
      const current = request!
      return {
        ok: true,
        request: {
          ...current,
          status: action.type === 'return' ? 'returned' : 'rejected',
          currentStageIndex: null,
          updatedAt: at,
          history: [
            ...current.history,
            entry(ctx, action.type, actorId, {
              stageIndex: current.currentStageIndex!,
              stageName: current.stages[current.currentStageIndex!].name,
              comment,
              notifyApplicant: action.notifyApplicant,
            }),
          ],
        },
      }
    }

    case 'withdraw': {
      const current = request!
      return {
        ok: true,
        request: {
          ...current,
          status: 'withdrawn',
          currentStageIndex: null,
          updatedAt: at,
          history: [...current.history, entry(ctx, 'withdraw', actorId)],
        },
      }
    }
  }
}
