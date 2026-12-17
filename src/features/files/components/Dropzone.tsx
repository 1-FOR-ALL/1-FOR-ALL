import { Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '../../../components/ui/Button'

/** 上傳拖放區（設計稿 3）：高 240、2px 虛線 ink、paper-soft 底；拖曳進來時改 yellow-50 底 */
export function Dropzone({ onFiles }: { onFiles: (files: File[]) => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault()
        setDragging(false)
        onFiles([...event.dataTransfer.files])
      }}
      className={`flex h-60 flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed border-ink ${dragging ? 'bg-yellow-50' : 'bg-paper-soft'}`}
    >
      <span className="flex size-14 items-center justify-center rounded-full bg-yellow-100">
        <Upload className="size-5 text-ink" strokeWidth={1.5} aria-hidden="true" />
      </span>
      <p className="text-[15px] leading-6 text-ink">拖曳檔案至此，或</p>
      <Button variant="secondary" onClick={() => inputRef.current?.click()}>
        選擇檔案
      </Button>
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        aria-label="選擇檔案"
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])])
          event.target.value = ''
        }}
      />
    </div>
  )
}
