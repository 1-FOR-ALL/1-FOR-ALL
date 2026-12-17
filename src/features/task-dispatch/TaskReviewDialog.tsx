import { useContext, useState } from 'react'
import { TextArea } from '../../components/ui/TextArea'
import type { TaskActionResult } from './actions'
import type { ReviewOutcome, Task, TaskSubmission } from './model'
import { TaskStorageRecovery } from './storageRecovery'
import { TaskFacts, TaskResult } from './TaskDetails'
import { TaskButton, TaskConfirmation, TaskDialog } from './TaskDialog'

export function TaskReviewDialog({
  task,
  currentTask,
  submission,
  onRefresh,
  onClose,
  onReview,
  onSuccess,
}: {
  task: Task
  currentTask?: Task
  submission: TaskSubmission
  onRefresh: (task: Task) => void
  onClose: () => void
  onReview: (outcome: ReviewOutcome, opinion: string) => Promise<TaskActionResult>
  onSuccess: (outcome: ReviewOutcome) => void
}) {
  const recovery = useContext(TaskStorageRecovery)
  const [opinion, setOpinion] = useState('')
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState<ReviewOutcome>()
  const samePendingResult = currentTask?.status === 'pendingReview' && currentTask.pendingSubmissionId === submission.id
  const needsRefresh = !recovery && (currentTask?.revision !== task.revision || !samePendingResult)
  const refreshTarget = needsRefresh && samePendingResult ? currentTask : undefined

  function prompt(outcome: ReviewOutcome) {
    if (outcome === 'returned' && !opinion.trim()) {
      setError('請填寫退回原因。')
      return
    }
    setError('')
    setConfirmation(outcome)
  }

  if (confirmation && !needsRefresh) {
    const returned = confirmation === 'returned'
    return (
      <TaskConfirmation
        title={returned ? '確認退回修改？' : '確認審核通過？'}
        label={returned ? '確認退回' : '確認通過'}
        tone={returned ? 'danger' : 'primary'}
        onCancel={() => setConfirmation(undefined)}
        onConfirm={() => onReview(confirmation, opinion)}
        onSuccess={() => onSuccess(confirmation)}
      >
        <p className="text-sm whitespace-pre-wrap wrap-anywhere">{returned ? opinion.trim() : '確認後，這筆任務將標記為「已完成」。'}</p>
      </TaskConfirmation>
    )
  }

  return (
    <TaskDialog
      title="任務成果審核"
      wide
      onClose={onClose}
      footer={
        <>
          <TaskButton className="sm:min-w-[86px]" onClick={onClose}>
            關閉
          </TaskButton>
          <TaskButton className="sm:min-w-[106px]" requiresStorage disabled={needsRefresh} onClick={() => prompt('returned')}>
            退回修改
          </TaskButton>
          <TaskButton
            className="sm:min-w-[110px]"
            tone="primary"
            requiresStorage
            disabled={needsRefresh}
            onClick={() => prompt('approved')}
          >
            審核通過
          </TaskButton>
        </>
      }
    >
      <div className="grid gap-4">
        {needsRefresh && (
          <div className="grid justify-items-start gap-2 rounded border border-warning/30 bg-warning/5 p-3 text-sm">
            <p role="alert">
              {refreshTarget ? '其他分頁更新了這筆任務。請載入新版後重新確認審核。' : '這份成果已無法審核。你可以複製已填寫的審核意見。'}
            </p>
            {refreshTarget && (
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
        <TaskFacts task={task} review />
        <TaskResult submission={submission} />

        <TextArea
          label="審核意見"
          name="opinion"
          value={opinion}
          error={error || undefined}
          className="[&_textarea]:h-16"
          placeholder="請填寫審核意見"
          onChange={(event) => {
            setOpinion(event.target.value)
            setError('')
          }}
        />
      </div>
    </TaskDialog>
  )
}
