import { useState } from 'react'
import { TextArea } from '../../components/ui/TextArea'
import type { TaskActionResult } from './actions'
import type { ReviewOutcome, Task, TaskSubmission } from './model'
import { TaskFacts, TaskResult } from './TaskDetails'
import { TaskButton, TaskConfirmation, TaskDialog } from './TaskDialog'

export function TaskReviewDialog({
  task,
  submission,
  onClose,
  onReview,
  onSuccess,
}: {
  task: Task
  submission: TaskSubmission
  onClose: () => void
  onReview: (outcome: ReviewOutcome, opinion: string) => Promise<TaskActionResult>
  onSuccess: (outcome: ReviewOutcome) => void
}) {
  const [opinion, setOpinion] = useState('')
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState<ReviewOutcome>()

  function prompt(outcome: ReviewOutcome) {
    if (outcome === 'returned' && !opinion.trim()) {
      setError('請填寫退回原因。')
      return
    }
    setError('')
    setConfirmation(outcome)
  }

  if (confirmation) {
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
          <TaskButton className="sm:min-w-[106px]" onClick={() => prompt('returned')}>
            退回修改
          </TaskButton>
          <TaskButton className="sm:min-w-[110px]" tone="primary" onClick={() => prompt('approved')}>
            審核通過
          </TaskButton>
        </>
      }
    >
      <div className="grid gap-4">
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
