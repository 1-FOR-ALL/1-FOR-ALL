export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024

export const ATTACHMENT_RULE_MESSAGE = '僅接受 PDF / JPG / PNG，單檔 10MB 以內'

const allowedMimeTypes = ['application/pdf', 'image/jpeg', 'image/png']
const allowedExtensions = ['.pdf', '.jpg', '.jpeg', '.png']

/** 檢查要附加的檔案；不符合時回傳錯誤訊息，符合時回傳 null */
export function validateAttachmentFile(file: { name: string; type: string; size: number }): string | null {
  const name = file.name.toLowerCase()
  const typeOk =
    allowedMimeTypes.includes(file.type) || allowedExtensions.some((extension) => name.endsWith(extension))
  if (!typeOk || file.size > MAX_ATTACHMENT_BYTES) return ATTACHMENT_RULE_MESSAGE
  return null
}

/** 顯示用檔案大小：1 MB 以上用 MB（一位小數），其餘用 KB */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}
