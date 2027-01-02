import { Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { FieldError } from '../../../components/ui/FieldError'
import { folderMessage } from '../domain/upload'

/**
 * 拖進來的項目分成檔案與資料夾。網頁不能上傳資料夾：瀏覽器會把資料夾當成一個項目交出來，
 * 上傳時卻讀不到內容（net::ERR_ACCESS_DENIED），所以在這裡先擋下。
 * 瀏覽器不提供 webkitGetAsEntry 時全部視為檔案。
 */
function splitDropped(data: DataTransfer): { files: File[]; folders: string[] } {
  const items = [...(data.items ?? [])].filter((item) => item.kind === 'file')
  if (items.length === 0 || typeof items[0].webkitGetAsEntry !== 'function') return { files: [...data.files], folders: [] }
  const files: File[] = []
  const folders: string[] = []
  for (const item of items) {
    const entry = item.webkitGetAsEntry()
    if (entry?.isDirectory) folders.push(entry.name)
    else {
      const file = item.getAsFile()
      if (file) files.push(file)
    }
  }
  return { files, folders }
}

/** 上傳拖放區（設計稿 3）：高 240、2px 虛線 ink、paper-soft 底；拖曳進來時改 yellow-50 底 */
export function Dropzone({ onFiles }: { onFiles: (files: File[]) => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  // 上一次拖進的資料夾；下一次拖放或選擇檔案時清除
  const [folders, setFolders] = useState<string[]>([])

  return (
    <>
      <div
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          const dropped = splitDropped(event.dataTransfer)
          setFolders(dropped.folders)
          onFiles(dropped.files)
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
            setFolders([])
            onFiles([...(event.target.files ?? [])])
            event.target.value = ''
          }}
        />
      </div>
      {folders.map((name) => (
        <FieldError key={name}>{folderMessage(name)}</FieldError>
      ))}
    </>
  )
}
