import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { FieldError } from '../../components/ui/FieldError'
import { TextField } from '../../components/ui/TextField'
import { isVideoFile, readVideoDuration } from './videoDuration'

const attachmentLimitMb = 10
const videoLimitMb = 20
const bytesPerMb = 1024 * 1024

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
      {url && isVideoFile(file) && <video controls src={url} className="max-h-80 w-full" />}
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
  const [status, setStatus] = useState<'select' | 'reading' | 'failed'>('select')
  const [videoCheck, setVideoCheck] = useState<{ file: File; error?: string }>()
  const [preview, setPreview] = useState(false)
  const video = file && isVideoFile(file)
  const limitMb = video ? videoLimitMb : attachmentLimitMb
  const oversized = !!file && file.size > limitMb * bytesPerMb
  const check = videoCheck?.file === file ? videoCheck : undefined
  const error = oversized ? `${video ? '影片' : '檔案'}超過 ${limitMb} MB` : check?.error
  const checking = !!video && !oversized && !check
  const ready = file && !error && !checking
  const reader = useRef<FileReader>(null)

  useEffect(() => {
    if (!file || !video || oversized) return
    const controller = new AbortController()
    void readVideoDuration(file, controller.signal).then(
      (seconds) => {
        if (!controller.signal.aborted) setVideoCheck({ file, error: seconds > 60 ? '影片超過 1 分鐘' : undefined })
      },
      (cause: unknown) => {
        if (!controller.signal.aborted) setVideoCheck({ file, error: cause instanceof Error ? cause.message : '無法讀取這支影片' })
      },
    )
    return () => controller.abort()
  }, [file, video, oversized])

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
          hint={`影片上限 ${videoLimitMb} MB、最長 1 分鐘，其他附件上限 ${attachmentLimitMb} MB。`}
          onChange={(event) => setFile(event.target.files?.[0])}
        />
      )}
      {file && <p className="text-sm font-bold wrap-anywhere">{file.name}</p>}
      {checking && (
        <p role="status" className="text-sm text-ink-2">
          正在確認影片長度…
        </p>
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
