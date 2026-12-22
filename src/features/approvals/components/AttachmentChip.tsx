import { FileText, X } from 'lucide-react'
import { formatFileSize } from '../domain/attachments'
import type { Attachment } from '../domain/types'
import { getAttachmentUrl } from '../store/attachmentFiles'

/**
 * 附件項目：檔名、大小，加上「下載」或「移除」。檔名放不下時截斷，滑鼠移上去顯示完整檔名。
 * 只有本次瀏覽選取的檔案可以下載；示範資料或先前工作階段的附件下載停用。
 */
export function AttachmentChip({ attachment, onRemove }: { attachment: Attachment; onRemove?: () => void }) {
  const url = getAttachmentUrl(attachment.id)

  return (
    <div className="inline-flex h-14 max-w-full items-center gap-3 rounded border border-line bg-white px-5">
      <FileText size={18} className="shrink-0 text-ink" aria-hidden="true" />
      <span title={attachment.name} className="min-w-0 truncate text-[15px] font-bold text-ink">
        {attachment.name}
      </span>
      <span className="shrink-0 font-mono text-[13px] text-ink-2">{formatFileSize(attachment.size)}</span>
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`移除 ${attachment.name}`}
          className="flex size-6 shrink-0 items-center justify-center rounded text-ink hover:bg-black/5"
        >
          <X size={16} aria-hidden="true" />
        </button>
      ) : url ? (
        <a href={url} download={attachment.name} className="shrink-0 text-[15px] font-bold text-teal-600 hover:underline">
          下載
        </a>
      ) : (
        <span aria-disabled="true" title="示範資料，無實際檔案" className="shrink-0 cursor-not-allowed text-[15px] font-bold text-ink-3">
          下載
        </span>
      )}
    </div>
  )
}
