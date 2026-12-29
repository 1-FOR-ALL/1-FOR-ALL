import { FileText, X } from 'lucide-react'
import { useState } from 'react'
import { isApiEnabled } from '../../../lib/api/client'
import { attachmentDownloadUrl } from '../api/approvalsApi'
import { formatFileSize } from '../domain/attachments'
import type { Attachment } from '../domain/types'
import { getAttachmentUrl } from '../store/attachmentFiles'

/**
 * 附件項目：檔名、大小，加上「下載」或「移除」。檔名一律完整顯示，放不下時換行，大小與按鈕移到檔名下方。
 * 本次瀏覽選取的檔案直接下載；後端模式下已上傳的附件（有 requestId）按下載時才向後端取得網址開啟，網址不保存。
 * 示範資料或先前工作階段的附件下載停用。
 */
export function AttachmentChip({
  attachment,
  onRemove,
  requestId,
}: {
  attachment: Attachment
  onRemove?: () => void
  /** 附件所屬的申請；後端模式用它向後端取得下載網址 */
  requestId?: string
}) {
  const url = getAttachmentUrl(attachment.id)
  const [downloadError, setDownloadError] = useState(false)
  const fromBackend = !url && !!requestId && isApiEnabled()

  async function download() {
    setDownloadError(false)
    try {
      const signed = await attachmentDownloadUrl(requestId!, attachment.id)
      const link = document.createElement('a')
      link.href = signed
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      link.click()
    } catch {
      setDownloadError(true)
    }
  }

  return (
    <div className="inline-flex min-h-14 max-w-full items-center gap-3 rounded border border-line bg-white px-5 py-2">
      <FileText size={18} className="shrink-0 text-ink" aria-hidden="true" />
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <span className="max-w-full text-[15px] font-bold wrap-anywhere text-ink">{attachment.name}</span>
        <span className="font-mono text-[13px] text-ink-2">{formatFileSize(attachment.size)}</span>
        {onRemove ? (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`移除 ${attachment.name}`}
            className="flex size-6 items-center justify-center rounded text-ink hover:bg-black/5"
          >
            <X size={16} aria-hidden="true" />
          </button>
        ) : url ? (
          <a
            href={url}
            download={attachment.name}
            aria-label={`下載 ${attachment.name}`}
            className="text-[15px] font-bold text-teal-600 hover:underline"
          >
            下載
          </a>
        ) : fromBackend ? (
          <button
            type="button"
            onClick={() => void download()}
            aria-label={`下載 ${attachment.name}`}
            className="text-[15px] font-bold text-teal-600 hover:underline"
          >
            下載
          </button>
        ) : (
          <span aria-disabled="true" title="示範資料，無實際檔案" className="cursor-not-allowed text-[15px] font-bold text-ink-3">
            下載
          </span>
        )}
        {downloadError && (
          <span role="alert" className="basis-full text-[13px] text-warning">
            無法下載附件，請稍後再試
          </span>
        )}
      </div>
    </div>
  )
}
