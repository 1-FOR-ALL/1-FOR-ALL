import { fieldLimits, limitMessages } from './limits'

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024

export const ATTACHMENT_RULE_MESSAGE = '僅接受 PDF / JPG / PNG，單檔 10MB 以內'

const allowedMimeTypes = ['application/pdf', 'image/jpeg', 'image/png']
const allowedExtensions = ['.pdf', '.jpg', '.jpeg', '.png']

/** 檢查要附加的檔案；不符合時回傳錯誤訊息，符合時回傳 null */
export function validateAttachmentFile(file: { name: string; type: string; size: number }): string | null {
  const name = file.name.toLowerCase()
  const typeOk = allowedMimeTypes.includes(file.type) || allowedExtensions.some((extension) => name.endsWith(extension))
  if (!typeOk || file.size > MAX_ATTACHMENT_BYTES) return ATTACHMENT_RULE_MESSAGE
  return null
}

/** 顯示用檔案大小：1 MB 以上用 MB（一位小數），其餘用 KB */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/**
 * 加入附件時只收到上限為止：currentCount 是已有的附件數，incoming 依序加入，
 * 超過的不加入並回傳每筆申請最多 10 個附件的訊息。
 */
export function withinAttachmentLimit<T>(currentCount: number, incoming: readonly T[]): { accepted: T[]; error: string | null } {
  const room = Math.max(0, fieldLimits.attachments - currentCount)
  const accepted = incoming.slice(0, room)
  return { accepted, error: accepted.length < incoming.length ? limitMessages.attachments : null }
}
