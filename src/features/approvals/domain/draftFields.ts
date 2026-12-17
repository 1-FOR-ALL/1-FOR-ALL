import type { ApprovalRequest, DraftFields } from './types'

export const STALE_DRAFT_MESSAGE = '這筆申請已在其他分頁更新，這次的修改沒有儲存。表單已換成最新內容，請重新修改後再儲存'

/** 表單的初始欄位：新申請是空白表單，修改時帶入申請目前的內容 */
export function initialFields(request: ApprovalRequest | undefined): DraftFields {
  if (!request) return { formType: null, subject: '', description: '', attachments: [], stages: [] }
  return {
    // 舊的請假申請不能修改（isEditableBy 會導回詳情頁），這裡不帶入已停用的類型
    formType: request.formType === 'leave' ? null : request.formType,
    subject: request.subject,
    description: request.description,
    attachments: request.attachments,
    stages: request.stages,
  }
}

/**
 * 存檔時發現申請已在其他分頁更新：表單換成最新內容並提示使用者。
 * 不保留這次的修改，避免使用者再按一次儲存時，用舊欄位蓋掉其他分頁已儲存的內容。
 */
export function staleDraftState(latest: ApprovalRequest): { fields: DraftFields; error: string } {
  return { fields: initialFields(latest), error: STALE_DRAFT_MESSAGE }
}
