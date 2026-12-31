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
 * 後端剛從閒置喚醒時要等很久才回網址，等回來才開新分頁會被瀏覽器當成彈出視窗擋下，
 * 所以按下時就先開一個空白分頁（仍在使用者點擊當下），取得網址後再把它導向下載網址；等待期間顯示「準備下載中…」。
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
  const [preparing, setPreparing] = useState(false)
  const fromBackend = !url && !!requestId && isApiEnabled()

  async function download() {
    if (preparing) return
    setDownloadError(false)
    setPreparing(true)
    // 點擊當下先開分頁；瀏覽器不允許開新分頁時（回傳 null），取得網址後再用連結開啟
    const opened = window.open('', '_blank')
    if (opened) {
      opened.opener = null
      opened.document.title = '準備下載中…'
      opened.document.body.textContent = '準備下載中…'
    }
    try {
      const signed = await attachmentDownloadUrl(requestId!, attachment.id)
      if (opened && !opened.closed) {
        opened.location.replace(signed)
      } else {
        const link = document.createElement('a')
        link.href = signed
        link.target = '_blank'
        link.rel = 'noopener noreferrer'
        link.click()
      }
    } catch {
      opened?.close()
      setDownloadError(true)
    } finally {
      setPreparing(false)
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
            aria-busy={preparing}
            disabled={preparing}
            className="text-[15px] font-bold text-teal-600 hover:underline disabled:cursor-wait disabled:text-ink-3 disabled:no-underline"
          >
            {preparing ? '準備下載中…' : '下載'}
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
