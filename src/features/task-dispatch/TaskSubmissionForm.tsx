import { useContext, useId, useRef, useState } from 'react'
import { TextArea } from '../../components/ui/TextArea'
import { ProofButton } from './ProofButton'
import { PROOF_LIMIT_MIB, PROOF_TYPES, readProof, type Proof } from './proof'
import type { TaskActionResult } from './actions'
import { TASK_STATUS_LABELS, type Task } from './model'
import { ARCHIVED_TASK_NOTICE, taskLocked } from './directory'
import { TaskStorageRecovery } from './storageRecovery'
import { TaskButton, TaskDialog } from './TaskDialog'
import { useDraftGuard } from './useDraftGuard'
import { TaskFacts } from './TaskDetails'
import { TaskField, taskInputClass } from './TaskForm'
import { usePendingTaskWrite } from './write'

export function TaskSubmissionForm({
  task,
  currentTask,
  reassigned,
  onRefresh,
  onCancel,
  onSubmit,
  onSuccess,
}: {
  task: Task
  currentTask?: Task
  reassigned: boolean
  onRefresh: (task: Task) => void
  onCancel: () => void
  onSubmit: (description: string, attachment: Proof | null) => Promise<TaskActionResult>
  onSuccess: () => void
}) {
  const id = useId()
  const recovery = useContext(TaskStorageRecovery)
  const generation = useRef(0)
  const input = useRef<HTMLInputElement>(null)
  const [description, setDescription] = useState('')
  const [attachment, setAttachment] = useState<Proof | null>(null)
  const [attachmentError, setAttachmentError] = useState('')
  const [reading, setReading] = useState(false)
  const [error, setError] = useState<Extract<TaskActionResult, { ok: false }>>()
  const { pending, run } = usePendingTaskWrite()
  const hasDraft = Boolean(description || attachment || reading)
  const { confirmDiscard, continueEditing, discardDraft, requestCancel } = useDraftGuard(hasDraft, pending, onCancel)
  const archived = Boolean(currentTask && taskLocked(currentTask))
  const changedTask = !recovery && currentTask && currentTask.revision !== task.revision ? currentTask : undefined
  const lostAccess = !currentTask
  const unavailable = archived || lostAccess
  const canRefresh = changedTask?.status === 'inProgress' || changedTask?.status === 'returned'
  const proofMode = task.remote ? 'api' : 'demo'
  const retry = task.status === 'returned'
  const unconfirmed = error?.code === 'unconfirmed'

  async function selectFile(file: File) {
    const attempt = ++generation.current
    setAttachment(null)
    setReading(true)
    setAttachmentError('')
    if (!unconfirmed) setError(undefined)
    try {
      const proof = await readProof(file, proofMode)
      if (generation.current === attempt) setAttachment(proof)
    } catch (failure) {
      if (generation.current === attempt) {
        setAttachmentError(failure instanceof Error ? failure.message.replace('證明文件', '附件') : '無法讀取附件。')
      }
    } finally {
      if (generation.current === attempt) setReading(false)
    }
  }

  function removeAttachment() {
    generation.current += 1
    setAttachment(null)
    setAttachmentError('')
    if (error?.code === 'validation' && !error.field) setError(undefined)
    setReading(false)
    if (input.current) input.current.value = ''
  }

  const blocked = pending || reading || Boolean(attachmentError) || Boolean(changedTask) || unavailable
  const title = retry ? '重新提交任務成果' : '提交任務成果'
  return (
    <TaskDialog
      title={confirmDiscard ? '放棄成果草稿？' : title}
      onClose={requestCancel}
      footer={
        confirmDiscard ? (
          <>
            <TaskButton onClick={continueEditing}>繼續編輯</TaskButton>
            <TaskButton tone="danger" onClick={discardDraft}>
              放棄
            </TaskButton>
          </>
        ) : (
          <>
            <TaskButton disabled={pending} onClick={requestCancel}>
              取消
            </TaskButton>
            <TaskButton tone="primary" type="submit" form={id} requiresStorage disabled={blocked}>
              送出審核
            </TaskButton>
          </>
        )
      }
    >
      {confirmDiscard && <p className="text-sm text-ink-2">放棄後，已填寫的成果說明和選取的附件都會清除。</p>}
      <form
        id={id}
        noValidate
        inert={pending || confirmDiscard}
        className={confirmDiscard ? 'hidden' : 'grid gap-4'}
        onSubmit={async (event) => {
          event.preventDefault()
          if (blocked || recovery || confirmDiscard) return
          const result = await run(() => onSubmit(description, attachment))
          if (!result) return
          if (result.ok) onSuccess()
          else if (result.field === 'attachment') setAttachmentError(result.message)
          else setError(result.code === 'unreadable' ? undefined : result)
        }}
      >
        {changedTask && !archived && (
          <div className="grid justify-items-start gap-2 rounded border border-warning/30 bg-warning/5 p-3 text-sm">
            <p role="alert">
              {unconfirmed ? error.message : '其他分頁更新了這筆任務。'}
              目前狀態為「{TASK_STATUS_LABELS[changedTask.status]}」。
              {canRefresh ? '請確認新版任務後再送審。' : '目前無法送審，你可以複製成果說明。'}
            </p>
            {canRefresh && (
              <TaskButton
                onClick={() => {
                  onRefresh(changedTask)
                  if (error?.field !== 'description') setError(undefined)
                }}
              >
                載入新版並保留草稿
              </TaskButton>
            )}
          </div>
        )}
        {unavailable && (
          <p role="alert" className="text-sm text-warning">
            {unconfirmed && '無法確認本次送審結果。請向主管核對成果是否送達，避免重複送審。'}
            {archived ? ARCHIVED_TASK_NOTICE : reassigned ? '這筆任務已改派給其他負責人，無法再送審。' : '這筆任務已無法存取。'}
            放棄草稿前，請先複製需要的成果說明。
          </p>
        )}
        {!lostAccess && (
          <>
            <TaskFacts task={task} />
            {task.returnReason && <p className="rounded-sm bg-warning/5 p-2 text-sm text-warning">退回原因：{task.returnReason}</p>}
          </>
        )}

        <TextArea
          label={
            <>
              成果說明<span className="text-warning"> *</span>
            </>
          }
          name="description"
          maxLength={task.remote ? 2000 : undefined}
          required
          value={description}
          error={error?.field === 'description' ? error.message : undefined}
          className="[&_textarea]:h-24"
          placeholder="請說明完成的內容與結果"
          onChange={(event) => {
            setDescription(event.target.value)
            if (error?.field === 'description' || (error?.code === 'validation' && !error.field)) setError(undefined)
          }}
        />
        <TaskField label="附件（選填）" error={attachmentError}>
          <input
            ref={input}
            name="attachment"
            type="file"
            accept={PROOF_TYPES.join(',')}
            aria-invalid={Boolean(attachmentError)}
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void selectFile(file)
              else removeAttachment()
            }}
            className={`${taskInputClass} file:mr-3 file:rounded-sm file:border-0 file:bg-paper-soft file:px-2 file:py-1 file:font-semibold`}
          />
        </TaskField>
        <p className="text-xs text-ink-2">PDF、PNG 或 JPEG，單一檔案上限 {PROOF_LIMIT_MIB[proofMode]} MiB。</p>
        {reading && (
          <p role="status" className="text-sm text-ink-2">
            正在讀取附件。
          </p>
        )}
        {(attachment || attachmentError) && (
          <div className="flex flex-wrap items-center gap-2">
            {attachment && <ProofButton proof={attachment} mode={proofMode} />}
            <TaskButton onClick={removeAttachment}>移除附件</TaskButton>
          </div>
        )}
        {error && error.field !== 'description' && !changedTask && !unavailable && (
          <p role="alert" className="text-sm text-warning">
            {error.message}
          </p>
        )}
      </form>
    </TaskDialog>
  )
}
