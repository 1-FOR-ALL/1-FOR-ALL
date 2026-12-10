import { useContext, useId, useRef, useState } from 'react'
import { TextArea } from '../../components/ui/TextArea'
import { ProofButton } from './ProofButton'
import { PROOF_TYPES, readProof, type Proof } from './proof'
import type { TaskActionResult } from './actions'
import { TASK_STATUS_LABELS, type Task } from './model'
import { TaskStorageRecovery } from './storageRecovery'
import { TaskButton, TaskDialog } from './TaskDialog'
import { TaskField, taskInputClass } from './TaskForm'
import { usePendingTaskWrite } from './write'

export function TaskSubmissionForm({
  task,
  currentTask,
  onRefresh,
  onCancel,
  onSubmit,
  onSuccess,
}: {
  task: Task
  currentTask?: Task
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
  const changedTask = currentTask && currentTask.revision !== task.revision ? currentTask : undefined
  const unavailable = !currentTask && !recovery
  const canRefresh = changedTask?.status === 'inProgress' || changedTask?.status === 'returned'
  const retry = task.status === 'returned'

  async function selectFile(file: File) {
    const attempt = ++generation.current
    setReading(true)
    setAttachmentError('')
    setError(undefined)
    try {
      const proof = await readProof(file)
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
    setReading(false)
    if (error?.field === 'attachment') setError(undefined)
    if (input.current) input.current.value = ''
  }

  return (
    <TaskDialog
      title={retry ? '重新提交任務成果' : '提交任務成果'}
      onClose={() => {
        if (!pending) onCancel()
      }}
      footer={
        <>
          <TaskButton disabled={pending} onClick={onCancel}>
            取消
          </TaskButton>
          <TaskButton
            tone="primary"
            type="submit"
            form={id}
            requiresStorage
            disabled={pending || reading || Boolean(attachmentError) || Boolean(changedTask) || unavailable}
          >
            送出審核
          </TaskButton>
        </>
      }
    >
      <form
        id={id}
        noValidate
        inert={pending}
        className="grid gap-4"
        onSubmit={async (event) => {
          event.preventDefault()
          if (reading || attachmentError || recovery || changedTask || unavailable) return
          const result = await run(() => onSubmit(description, attachment))
          if (!result) return
          if (result.ok) onSuccess()
          else setError(result.code === 'unreadable' ? undefined : result)
        }}
      >
        {changedTask && (
          <div className="grid justify-items-start gap-2 rounded border border-warning/30 bg-warning/5 p-3 text-sm">
            <p role="alert">
              其他分頁更新了這筆任務，目前狀態為「{TASK_STATUS_LABELS[changedTask.status]}」。
              {canRefresh ? '請確認新版任務後再送審。' : '目前無法送審，你可以複製成果說明。'}
            </p>
            {canRefresh && (
              <TaskButton
                onClick={() => {
                  onRefresh(changedTask)
                  setError(undefined)
                }}
              >
                載入新版並保留草稿
              </TaskButton>
            )}
          </div>
        )}
        {unavailable && (
          <p role="alert" className="text-sm text-warning">
            這筆任務已無法存取。你可以複製成果說明。
          </p>
        )}
        <p className="text-sm font-semibold wrap-anywhere">{task.title}</p>
        {task.returnReason && <p className="rounded-sm bg-warning/5 p-2 text-sm text-warning">退回原因：{task.returnReason}</p>}

        <TextArea
          label={
            <>
              成果說明<span className="text-warning"> *</span>
            </>
          }
          name="description"
          required
          value={description}
          error={error?.field === 'description' ? error.message : undefined}
          className="[&_textarea]:h-24"
          placeholder="請說明完成的內容與結果"
          onChange={(event) => {
            setDescription(event.target.value)
            if (error?.field === 'description') setError(undefined)
          }}
        />
        <TaskField label="附件（選填）" error={attachmentError || (error?.field === 'attachment' ? error.message : undefined)}>
          <input
            ref={input}
            name="attachment"
            type="file"
            accept={PROOF_TYPES.join(',')}
            aria-invalid={Boolean(attachmentError || error?.field === 'attachment')}
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void selectFile(file)
            }}
            className={`${taskInputClass} file:mr-3 file:rounded-sm file:border-0 file:bg-paper-soft file:px-2 file:py-1 file:font-semibold`}
          />
        </TaskField>
        <p className="text-xs text-ink-2">PDF、PNG 或 JPEG，單一檔案上限 1 MiB。</p>
        {reading && (
          <p role="status" className="text-sm text-ink-2">
            正在讀取附件。
          </p>
        )}
        {(attachment || attachmentError) && (
          <div className="flex flex-wrap items-center gap-2">
            {attachment && <ProofButton proof={attachment} />}
            <TaskButton onClick={removeAttachment}>移除附件</TaskButton>
          </div>
        )}
        {error && error.field !== 'attachment' && error.field !== 'description' && !changedTask && !unavailable && (
          <p role="alert" className="text-sm text-warning">
            {error.message}
          </p>
        )}
      </form>
    </TaskDialog>
  )
}
