import { Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { ATTACHMENT_RULE_MESSAGE, withinAttachmentLimit } from '../domain/attachments'
import type { Attachment } from '../domain/types'
import { addAttachmentFile } from '../store/attachmentFiles'
import { AttachmentChip } from './AttachmentChip'

/** 附件上傳：拖曳或選擇檔案；不符合規則的檔案不加入並顯示錯誤。disabled 時（存檔中）不接受拖曳；按鈕由外層 fieldset 停用 */
export function UploadArea({
  attachments,
  onChange,
  disabled = false,
}: {
  attachments: Attachment[]
  onChange: (attachments: Attachment[]) => void
  disabled?: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function addFiles(files: FileList | null) {
    if (!files || disabled) return
    // 每筆申請最多 10 個附件：超過的檔案不加入
    const { accepted, error: limitError } = withinAttachmentLimit(attachments.length, Array.from(files))
    const added: Attachment[] = []
    let rejected = false
    for (const file of accepted) {
      const result = addAttachmentFile(file)
      if (result.ok) added.push(result.attachment)
      else rejected = true
    }
    setError(rejected ? ATTACHMENT_RULE_MESSAGE : limitError)
    if (added.length > 0) onChange([...attachments, ...added])
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        onDragOver={(event) => {
          event.preventDefault()
          if (!disabled) setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          addFiles(event.dataTransfer.files)
        }}
        className={`flex flex-col items-center gap-4 rounded border-2 border-dashed px-6 py-8 ${
          dragging ? 'border-yellow-400 bg-yellow-50' : 'border-ink bg-paper-soft'
        }`}
      >
        <span className="flex size-14 items-center justify-center rounded-full bg-yellow-100 text-ink">
          <Upload size={24} aria-hidden="true" />
        </span>
        <p className="text-[16px] text-ink">拖曳檔案至此，或</p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="h-11 rounded border border-ink bg-white px-4 text-[16px] font-bold text-ink hover:bg-paper-soft"
        >
          選擇檔案
        </button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          className="hidden"
          onChange={(event) => {
            addFiles(event.target.files)
            event.target.value = ''
          }}
        />
      </div>
      <p className={`text-[13px] ${error ? 'text-warning' : 'text-ink-3'}`} role={error ? 'alert' : undefined}>
        {error ?? 'PDF / JPG / PNG，單檔 10MB 以內'}
      </p>
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {attachments.map((attachment) => (
            <AttachmentChip
              key={attachment.id}
              attachment={attachment}
              onRemove={() => onChange(attachments.filter((item) => item.id !== attachment.id))}
            />
          ))}
        </div>
      )}
    </div>
  )
}
