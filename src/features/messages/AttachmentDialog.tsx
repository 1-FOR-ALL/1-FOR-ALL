import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { FieldError } from '../../components/ui/FieldError'
import { TextField } from '../../components/ui/TextField'

function useFileUrl(file?: File) {
  const [preview, setPreview] = useState<{ file: File; url: string }>()
  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    let active = true
    queueMicrotask(() => {
      if (active) setPreview({ file, url })
    })
    return () => {
      active = false
      URL.revokeObjectURL(url)
    }
  }, [file])
  return preview && preview.file === file ? preview.url : undefined
}

export function ImagePreview({ file, alt, className }: { file: File; alt: string; className: string }) {
  const url = useFileUrl(file)
  return url ? <img src={url} alt={alt} className={className} /> : null
}

export function AttachmentPreview({ file, onClose }: { file: File; onClose: () => void }) {
  const url = useFileUrl(file)
  return (
    <Dialog
      title="預覽附件"
      onClose={onClose}
      actions={
        <Button variant="secondary" onClick={onClose}>
          關閉預覽
        </Button>
      }
    >
      <p className="text-sm font-bold wrap-anywhere">{file.name}</p>
      {url && file.type.startsWith('image/') && <img src={url} alt={file.name} className="max-h-80 w-full object-contain" />}
      {url && file.type.startsWith('video/') && <video controls src={url} className="max-h-80 w-full" />}
      {url && file.type === 'application/pdf' && <object data={url} type="application/pdf" aria-label="PDF 預覽" className="h-72 w-full" />}
      {url && (
        <a href={url} download={file.name} className="w-fit text-sm text-teal-600 underline">
          下載附件
        </a>
      )}
    </Dialog>
  )
}

export function AttachmentDialog({ onClose, onSend }: { onClose: () => void; onSend: (file: File) => void }) {
  const [file, setFile] = useState<File>()
  const [error, setError] = useState('')
  const [status, setStatus] = useState<'select' | 'reading' | 'failed'>('select')
  const [validatedVideo, setValidatedVideo] = useState<File>()
  const [preview, setPreview] = useState(false)
  const url = useFileUrl(file)
  const video = file?.type.startsWith('video/') ?? false
  const ready = file && !error && (!video || file === validatedVideo)
  const reader = useRef<FileReader>(null)

  useEffect(
    () => () => {
      if (reader.current?.readyState === FileReader.LOADING) reader.current.abort()
    },
    [],
  )

  function send() {
    if (!file || !ready || reader.current?.readyState === FileReader.LOADING) return
    const nextReader = new FileReader()
    reader.current = nextReader
    setStatus('reading')
    nextReader.onload = () => onSend(file)
    nextReader.onerror = () => setStatus('failed')
    nextReader.readAsArrayBuffer(file)
  }

  if (preview && file) return <AttachmentPreview file={file} onClose={() => setPreview(false)} />

  return (
    <Dialog
      title={status === 'failed' ? '無法讀取附件' : '傳送附件'}
      onClose={status === 'reading' ? undefined : onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose} disabled={status === 'reading'}>
            取消
          </Button>
          {status === 'failed' ? (
            <Button onClick={() => setStatus('select')}>返回重試</Button>
          ) : (
            <Button onClick={send} disabled={!ready || status === 'reading'}>
              傳送附件
            </Button>
          )}
        </>
      }
    >
      {status === 'select' && (
        <TextField
          autoFocus
          label="選擇要上傳的檔案"
          type="file"
          hint="檔案上限 10 MB，影片最長 1 分鐘。"
          onChange={(event) => {
            const selected = event.target.files?.[0]
            setError(selected && selected.size > 10 * 1024 * 1024 ? '檔案超過 10 MB' : '')
            setFile(selected)
            setValidatedVideo(undefined)
          }}
        />
      )}
      {file && <p className="text-sm font-bold wrap-anywhere">{file.name}</p>}
      {video && url && !validatedVideo && status === 'select' && !error && (
        <video
          key={url}
          src={url}
          preload="metadata"
          className="hidden"
          onLoadedMetadata={(event) => {
            if (!Number.isFinite(event.currentTarget.duration)) setError('無法讀取影片長度')
            else if (event.currentTarget.duration > 60) setError('影片超過 1 分鐘')
            else setValidatedVideo(file)
          }}
          onError={() => setError('無法讀取這支影片')}
        />
      )}
      {error && <FieldError>{error}</FieldError>}
      {status === 'reading' && (
        <p role="status" className="text-sm">
          正在讀取附件…
        </p>
      )}
      {status === 'failed' && (
        <p className="text-sm text-ink-2" role="alert">
          附件與訊息草稿已保留。可返回重試。
        </p>
      )}
      {status === 'select' && ready && (
        <Button variant="secondary" className="w-fit" onClick={() => setPreview(true)}>
          預覽附件
        </Button>
      )}
    </Dialog>
  )
}
