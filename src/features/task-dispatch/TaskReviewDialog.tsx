import { useContext, useState } from 'react'
import { TextArea } from '../../components/ui/TextArea'
import type { TaskActionResult } from './actions'
import type { ReviewOutcome, Task, TaskSubmission } from './model'
import { TaskStorageRecovery } from './storageRecovery'
import { TaskFacts, TaskResult } from './TaskDetails'
import { TaskButton, TaskConfirmation, TaskDialog } from './TaskDialog'
import { useDraftGuard } from './useDraftGuard'

export function TaskReviewDialog({
  task,
  currentTask,
  submission,
  submitting,
  failure,
  onClearFailure,
  onRefresh,
  onClose,
  onReview,
  onSuccess,
}: {
  task: Task
  currentTask?: Task
  submission: TaskSubmission
  submitting: boolean
  failure?: Extract<TaskActionResult, { ok: false }>
  onClearFailure: () => void
  onRefresh: (task: Task) => void
  onClose: () => void
  onReview: (outcome: ReviewOutcome, opinion: string) => Promise<TaskActionResult>
  onSuccess: (outcome: ReviewOutcome) => void
}) {
  const recovery = useContext(TaskStorageRecovery)
  const [opinion, setOpinion] = useState('')
  const [error, setError] = useState('')
  const reviewError = failure?.field === 'opinion' ? undefined : failure?.message
  const [confirmation, setConfirmation] = useState<ReviewOutcome>()
  const samePendingResult = currentTask?.status === 'pendingReview' && currentTask.pendingSubmissionId === submission.id
  const sameVersion = samePendingResult && currentTask?.revision === task.revision
  const needsRefresh = !recovery && !sameVersion
  const refreshTarget = needsRefresh && samePendingResult ? currentTask : undefined

  function prompt(outcome: ReviewOutcome) {
    if (submitting) return
    if (outcome === 'returned' && !opinion.trim()) {
      setError('請填寫退回原因。')
      return
    }
    setError('')
    onClearFailure()
    setConfirmation(outcome)
  }

  // 若清單已確認本筆離開待審狀態，仍可關閉並繼續處理下一筆。
  const closeLocked = submitting && (Boolean(recovery) || samePendingResult)
  const { confirmDiscard, continueEditing, discardDraft, requestCancel } = useDraftGuard(Boolean(opinion.trim()), closeLocked, onClose)

  // 確認只適用於已核對的版本。失去連線或版本有變時保留意見，但必須重新確認。
  if (confirmation && !sameVersion) setConfirmation(undefined)

  if (confirmDiscard) {
    return (
      <TaskDialog
        title="放棄審核意見？"
        onClose={continueEditing}
        footer={
          <>
            <TaskButton onClick={continueEditing}>繼續編輯</TaskButton>
            <TaskButton tone="danger" onClick={discardDraft}>
              放棄
            </TaskButton>
          </>
        }
      >
        <p className="text-sm text-ink-2">放棄後，已填寫的審核意見會被清除。</p>
      </TaskDialog>
    )
  }

  if (confirmation && sameVersion) {
    const returned = confirmation === 'returned'
    const message = opinion.trim()
    return (
      <TaskConfirmation
        title={returned ? '確認退回修改？' : '確認審核通過？'}
        label={returned ? '確認退回' : '確認通過'}
        tone={returned ? 'danger' : 'primary'}
        onCancel={() => setConfirmation(undefined)}
        onConfirm={async () => {
          const result = await onReview(confirmation, message)
          if (!result.ok) setConfirmation(undefined)
          return result
        }}
        onSuccess={() => onSuccess(confirmation)}
      >
        <div className="grid gap-3 text-sm">
          <p className="font-semibold wrap-anywhere">{task.title}</p>
          {!returned && <p>確認後，這筆任務將標記為「已完成」。</p>}
          {message && (
            <div>
              <h3 className="mb-1 font-semibold">{returned ? '退回原因' : '審核意見'}</h3>
              <p className="whitespace-pre-wrap wrap-anywhere">{message}</p>
            </div>
          )}
        </div>
      </TaskConfirmation>
    )
  }

  return (
    <TaskDialog
      title="任務成果審核"
      wide
      onClose={requestCancel}
      footer={
        <>
          <TaskButton className="sm:min-w-[86px]" disabled={closeLocked} onClick={requestCancel}>
            關閉
          </TaskButton>
          <TaskButton className="sm:min-w-[106px]" requiresStorage disabled={needsRefresh || submitting} onClick={() => prompt('returned')}>
            退回修改
          </TaskButton>
          <TaskButton
            className="sm:min-w-[110px]"
            tone="primary"
            requiresStorage
            disabled={needsRefresh || submitting}
            onClick={() => prompt('approved')}
          >
            審核通過
          </TaskButton>
        </>
      }
    >
      <div className="grid gap-4">
        {submitting && <p role="status">正在送出審核結果，請稍候。</p>}
        {(needsRefresh || reviewError) && (
          <div className="grid justify-items-start gap-2 rounded border border-warning/30 bg-warning/5 p-3 text-sm">
            <p role="alert">
              {reviewError ||
                (refreshTarget ? '其他分頁更新了這筆任務。請載入新版後重新確認審核。' : '這份成果已無法審核。你可以複製已填寫的審核意見。')}
            </p>
            {refreshTarget && !submitting && (
              <TaskButton
                onClick={() => {
                  setConfirmation(undefined)
                  onRefresh(refreshTarget)
                }}
              >
                載入新版並保留意見
              </TaskButton>
            )}
          </div>
        )}
        {samePendingResult && (
          <>
            <TaskFacts task={task} review />
            <TaskResult task={task} submission={submission} />
          </>
        )}

        <TextArea
          label="審核意見"
          name="opinion"
          maxLength={task.remote ? 1000 : undefined}
          value={opinion}
          readOnly={submitting}
          error={error || (failure?.field === 'opinion' ? failure.message : undefined)}
          className="[&_textarea]:h-16"
          placeholder="請填寫審核意見"
          onChange={(event) => {
            setOpinion(event.target.value)
            setError('')
            if (failure?.field === 'opinion') onClearFailure()
          }}
        />
      </div>
    </TaskDialog>
  )
}
