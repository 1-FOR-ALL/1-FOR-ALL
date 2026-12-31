import type { DraftFields, WorkflowError } from './types'

/**
 * 欄位長度與數量上限，和後端（/api/approvals 的 zod 檢查與附件上限）一致。
 * 示範模式與後端模式共用；長度以去掉前後空白後的字數計算，和後端的 trim().max() 相同。
 */
export const fieldLimits = {
  subject: 100,
  description: 2000,
  stageName: 50,
  stages: 10,
  comment: 1000,
  attachments: 10,
} as const

export const limitMessages = {
  subject: `主旨最多 ${fieldLimits.subject} 字`,
  description: `內容說明最多 ${fieldLimits.description} 字`,
  stageName: `關卡名稱最多 ${fieldLimits.stageName} 字`,
  stages: `最多 ${fieldLimits.stages} 個簽核關卡`,
  comment: `意見最多 ${fieldLimits.comment} 字`,
  attachments: `每筆申請最多 ${fieldLimits.attachments} 個附件`,
} as const

/** 去掉前後空白後超過 max 字 */
export function isTooLong(value: string, max: number): boolean {
  return value.trim().length > max
}

/** 存草稿與送出共用的上限檢查；都符合時回傳 null */
export function fieldLimitError(fields: DraftFields): WorkflowError | null {
  if (isTooLong(fields.subject, fieldLimits.subject)) return { message: limitMessages.subject, field: 'subject' }
  if (isTooLong(fields.description, fieldLimits.description)) return { message: limitMessages.description, field: 'description' }
  if (fields.stages.some((stage) => isTooLong(stage.name, fieldLimits.stageName)))
    return { message: limitMessages.stageName, field: 'stages' }
  if (fields.stages.length > fieldLimits.stages) return { message: limitMessages.stages, field: 'stages' }
  if (fields.attachments.length > fieldLimits.attachments) return { message: limitMessages.attachments, field: 'attachments' }
  return null
}

/** 簽核意見的上限檢查 */
export function commentLimitError(comment: string): WorkflowError | null {
  return isTooLong(comment, fieldLimits.comment) ? { message: limitMessages.comment, field: 'comment' } : null
}
