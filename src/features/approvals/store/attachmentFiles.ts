import { validateAttachmentFile } from '../domain/attachments'
import type { Attachment } from '../domain/types'

/**
 * 本次瀏覽選取的附件檔案：以附件 id 對應 object URL，只存在記憶體。
 * 重新整理或示範資料的附件找不到 URL，畫面上的下載就會停用。
 */
const fileUrls = new Map<string, string>()
/** 後端模式存草稿時要上傳的檔案本身；上傳成功後表單換成後端的附件，這裡的對應就用不到了 */
const files = new Map<string, File>()

export type AddFileResult = { ok: true; attachment: Attachment } | { ok: false; error: string }

export function addAttachmentFile(file: File, makeId: () => string = () => crypto.randomUUID()): AddFileResult {
  const error = validateAttachmentFile(file)
  if (error) return { ok: false, error }
  const attachment: Attachment = { id: makeId(), name: file.name, mimeType: file.type, size: file.size }
  fileUrls.set(attachment.id, URL.createObjectURL(file))
  files.set(attachment.id, file)
  return { ok: true, attachment }
}

/** 這次瀏覽選取、還沒上傳的檔案；找不到時回傳 undefined */
export function getAttachmentFile(attachmentId: string): File | undefined {
  return files.get(attachmentId)
}

/** 可下載時回傳 object URL；示範資料或先前工作階段的附件回傳 undefined */
export function getAttachmentUrl(attachmentId: string): string | undefined {
  return fileUrls.get(attachmentId)
}
