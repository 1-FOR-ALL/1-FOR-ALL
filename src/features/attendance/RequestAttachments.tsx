import { useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react'
import { ApiError } from '../../lib/api/client'
import { Button } from '../../components/ui/Button'
import { FieldError } from '../../components/ui/FieldError'
import { AttendanceDialog } from './AttendanceDialog'
import { useAttendance } from './attendanceContext'
import { downloadAttachment, listAttachments, sameAttachments, type Attachment } from './attachments'
import { attendanceError } from './attendanceApi'
import type { AttendanceRequest } from './model'
import { MAX_ATTACHMENTS } from './proof'
import { ProofButton } from './ProofButton'

export type AttachmentCheck = { files: Attachment[]; ready: boolean }

export function RequestAttachments({
  request,
  editable = false,
  onFilesLoaded,
}: {
  request: AttendanceRequest
  editable?: boolean
  onFilesLoaded?: (check: AttachmentCheck | undefined) => void
}) {
  const { store, leaveOperations } = useAttendance()
  const operation = leaveOperations?.get(request.id)
  const [loaded, setLoaded] = useState<{ source: AttendanceRequest['remote']; files: Attachment[]; changed: boolean }>()
  const [error, setError] = useState('')
  const [editError, setEditError] = useState('')
  const [pendingRemoval, setPendingRemoval] = useState<Attachment>()
  const [attempt, setAttempt] = useState(0)
  const [saving, startSaving] = useTransition()
  const { remote, application } = request
  const activeDownloads = useRef(new Map<string, Attachment>())
  const listVerified = useRef(false)
  const waitingLinks = useRef(new Map<string, () => void>())
  // 每份文件獨立追蹤。空字串表示正在讀取，失敗訊息保留到同一份文件重試成功。
  const proofIssues = store.remote?.proofIssues
  const [downloadIssues, setDownloadIssues] = useState(() => new Map(proofIssues?.get(request.id)))
  const id = remote?.id
  const count = remote?.attachmentCount
  const hasFiles = Boolean(count)
  // 員工與主管都依最新單據重讀附件，即使件數相同也可能已換檔。
  const files = loaded?.source === remote ? loaded?.files : undefined

  useLayoutEffect(() => {
    onFilesLoaded?.(files && !error && files.length === count ? { files, ready: !downloadIssues.size } : undefined)
  }, [files, count, error, downloadIssues, onFilesLoaded])

  // 下載跟著單據走，切回視窗刷新清單時，保留同一份文件正在進行的下載。
  useLayoutEffect(() => {
    const downloads = activeDownloads.current
    const links = waitingLinks.current
    return () => {
      downloads.clear()
      links.clear()
    }
  }, [id, hasFiles])

  // 下載連結和附件清單可能以任一順序回來。等最新清單確認檔案仍在才開啟。
  useLayoutEffect(() => {
    listVerified.current = Boolean(files)
    if (!files) return
    for (const open of waitingLinks.current.values()) open()
    waitingLinks.current.clear()
  }, [files])

  useEffect(() => {
    if (!id || !count) return
    let current = true
    async function loadFiles(leaveId: string) {
      try {
        const items = await listAttachments(leaveId)
        if (!current) return
        if (items.length !== count) throw new Error('附件清單尚未同步')
        const failures = proofIssues?.get(request.id)
        if (failures) {
          // 確認附件清單同步後，才移除已被替換的文件。
          const issues = new Map<string, string>()
          for (const [key, message] of failures) {
            const file = items.find((item) => item.id === key)
            const downloading = activeDownloads.current.get(key)
            if (file && (!downloading || file.file_name === downloading.file_name)) {
              issues.set(key, downloading ? '' : message)
            } else {
              activeDownloads.current.delete(key)
              failures.delete(key)
            }
          }
          if (!failures.size) proofIssues?.delete(request.id)
          setDownloadIssues(issues)
        }
        setLoaded((previous) => ({
          source: remote,
          files: items,
          changed: Boolean(previous && !sameAttachments(previous.files, items)),
        }))
        setError('')
      } catch (failure) {
        if (!current) return
        setError(failure instanceof ApiError ? attendanceError(failure) : '無法讀取證明文件，請重新讀取。')
      }
    }
    void loadFiles(id)
    return () => {
      current = false
    }
  }, [id, count, attempt, proofIssues, request.id, remote])

  if (application.type !== 'leave') return null
  if (!remote) return application.proof ? <ProofButton proof={application.proof} /> : '—'

  const editingBlocked = saving || Boolean(operation) || remote.awaitingStatus

  function confirmRemoval() {
    const api = store.remote
    if (!api || !pendingRemoval || !count || !files?.includes(pendingRemoval) || editingBlocked || request.decision) return
    setPendingRemoval(undefined)
    setEditError('')
    startSaving(async () => {
      setEditError(await api.removeProof(request.id, pendingRemoval.id, count))
    })
  }

  async function openFile(file: Attachment) {
    if (!id) return
    const attachmentId = file.id
    activeDownloads.current.set(attachmentId, file)
    const failures = proofIssues?.get(request.id) ?? new Map<string, string>()
    failures.set(attachmentId, '上次下載尚未確認。')
    proofIssues?.set(request.id, failures)
    setDownloadIssues((previous) => new Map(previous).set(attachmentId, ''))
    onFilesLoaded?.(undefined)
    try {
      const url = await downloadAttachment(id, attachmentId)
      if (activeDownloads.current.get(attachmentId) !== file) return
      function open() {
        if (activeDownloads.current.get(attachmentId) !== file) return
        const link = document.createElement('a')
        link.href = url
        link.download = file.file_name
        link.rel = 'noopener noreferrer'
        link.click()
        activeDownloads.current.delete(attachmentId)
        failures.delete(attachmentId)
        if (!failures.size) proofIssues?.delete(request.id)
        setDownloadIssues((previous) => {
          const next = new Map(previous)
          next.delete(attachmentId)
          return next
        })
      }
      if (listVerified.current) open()
      else waitingLinks.current.set(attachmentId, open)
    } catch (failure) {
      if (activeDownloads.current.get(attachmentId) !== file) return
      activeDownloads.current.delete(attachmentId)
      const message = attendanceError(failure)
      failures.set(attachmentId, message)
      setDownloadIssues((previous) => new Map(previous).set(attachmentId, message))
    }
  }

  function retry() {
    activeDownloads.current.clear()
    waitingLinks.current.clear()
    setError('')
    setLoaded(undefined)
    onFilesLoaded?.(undefined)
    setAttempt((value) => value + 1)
  }

  return (
    <div className="grid gap-2">
      {count ? (
        <>
          {!error && files?.length !== count && <span role="status">正在讀取證明文件…</span>}
          {files && loaded?.changed && <span role="status">證明文件已變更，請確認最新附件。</span>}
          {files?.map((file) => (
            <div key={file.id}>
              <button
                type="button"
                className="text-left font-bold wrap-anywhere underline"
                disabled={downloadIssues.get(file.id) === '' || Boolean(operation)}
                onClick={() => void openFile(file)}
              >
                {file.file_name}
              </button>
              {editable && !request.decision && (
                <button
                  type="button"
                  className="ml-2 text-sm underline"
                  aria-haspopup="dialog"
                  disabled={editingBlocked || downloadIssues.get(file.id) === ''}
                  onClick={() => setPendingRemoval(file)}
                >
                  移除附件
                </button>
              )}
              {downloadIssues.get(file.id) && <FieldError>{downloadIssues.get(file.id) + ' 請點選此檔名重試。'}</FieldError>}
            </div>
          ))}
        </>
      ) : remote.requiresAttachment ? (
        '尚缺必要證明文件'
      ) : (
        '—'
      )}
      {editable && !request.decision && (count ?? 0) < MAX_ATTACHMENTS && (
        <label className="cursor-pointer text-sm font-bold underline focus-within:outline-2">
          {saving || operation === 'uploading' ? '上傳中…' : count ? '新增證明文件' : '補傳證明文件'}
          <input
            type="file"
            className="sr-only"
            accept="application/pdf,image/png,image/jpeg"
            disabled={editingBlocked || (!!count && !files)}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (!file || !store.remote) return
              const api = store.remote
              startSaving(async () => {
                setEditError('')
                try {
                  setEditError(await api.attach(request.id, file, count ?? 0))
                } catch (failure) {
                  setEditError(failure instanceof Error ? failure.message : '上傳失敗，請重試。')
                }
              })
            }}
          />
        </label>
      )}
      {editable && !request.decision && (
        <span className="text-xs text-ink-2">
          每個檔案上限 5 MB，最多 5 個。{count === MAX_ATTACHMENTS && '已達上限，請先移除附件再補傳。'}
        </span>
      )}
      {editable && !request.decision && pendingRemoval && files?.includes(pendingRemoval) && (
        <AttendanceDialog
          title="確定移除附件？"
          onClose={() => setPendingRemoval(undefined)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setPendingRemoval(undefined)}>
                取消
              </Button>
              <Button variant="danger" disabled={editingBlocked} onClick={confirmRemoval}>
                確認移除
              </Button>
            </>
          }
        >
          <p className="wrap-anywhere">移除「{pendingRemoval.file_name}」後，可在假單待審核期間重新補傳。</p>
        </AttendanceDialog>
      )}
      {editError && <FieldError>{editError}</FieldError>}
      {error && <FieldError>{error}</FieldError>}
      {!!count && error && (
        <button type="button" className="text-left text-sm font-bold underline" onClick={retry}>
          重新讀取證明文件
        </button>
      )}
    </div>
  )
}
