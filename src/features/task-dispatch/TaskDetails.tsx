import { useState } from 'react'
import { ProofButton } from './ProofButton'
import type { TaskActionResult } from './actions'
import { findTaskUser, projectName } from './directory'
import { taskDeadline } from './list'
import { TASK_KIND_LABELS, type Task, type TaskSubmission } from './model'
import { TaskButton, TaskDialog } from './TaskDialog'
import { TaskStatusTag } from './TaskList'
import { usePendingTaskWrite } from './write'

export function TaskFacts({ task, review = false }: { task: Task; review?: boolean }) {
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-4 text-sm">
      <div className={review ? '' : 'col-span-2'}>
        <dt className="text-xs text-ink-2">任務名稱</dt>
        <dd className="mt-1 font-semibold wrap-anywhere">{task.title}</dd>
      </div>
      <div>
        <dt className="text-xs text-ink-2">負責人</dt>
        <dd className="mt-1">{findTaskUser(task.assigneeId)?.name}</dd>
      </div>
      <div>
        <dt className="text-xs text-ink-2">截止日</dt>
        <dd className="mt-1 font-mono tabular-nums">{taskDeadline(task.deadline)}</dd>
      </div>
      {review ? (
        <div>
          <dt className="text-xs text-ink-2">狀態</dt>
          <dd className="mt-1">
            <TaskStatusTag status={task.status} />
          </dd>
        </div>
      ) : (
        <div>
          <dt className="text-xs text-ink-2">任務類型</dt>
          <dd className="mt-1">{TASK_KIND_LABELS[task.kind]}</dd>
        </div>
      )}
      {!review && task.projectId && (
        <div>
          <dt className="text-xs text-ink-2">所屬專案</dt>
          <dd className="mt-1">{projectName(task.projectId) ?? '—'}</dd>
        </div>
      )}
    </dl>
  )
}

export function TaskResult({ submission }: { submission: TaskSubmission }) {
  return (
    <div className="grid gap-3 text-sm">
      <div>
        <h3 className="mb-1.5 font-semibold">成果說明</h3>
        <p className="rounded-sm border border-line bg-paper-soft p-3 whitespace-pre-wrap wrap-anywhere">{submission.description}</p>
      </div>
      {submission.attachment && (
        <div>
          <h3 className="mb-1.5 font-semibold">提交的附件</h3>
          <div className="flex min-h-9 items-center rounded-sm border border-line px-3 py-1">
            <ProofButton proof={submission.attachment} />
          </div>
        </div>
      )}
    </div>
  )
}

export function CompletedTaskResult({ task, submission, onClose }: { task: Task; submission: TaskSubmission; onClose: () => void }) {
  const review = submission.review
  return (
    <TaskDialog title="任務成果" wide onClose={onClose} footer={<TaskButton onClick={onClose}>關閉</TaskButton>}>
      <div className="grid gap-4">
        <TaskFacts task={task} review />
        {submission.assigneeId !== task.assigneeId && <p className="text-sm">提交者 {findTaskUser(submission.assigneeId)?.name}</p>}
        <TaskResult submission={submission} />
        <div className="text-sm">
          <h3 className="mb-1.5 font-semibold">最近一次成果的審核結果</h3>
          <p>{review ? (review.outcome === 'approved' ? '審核通過' : '退回修改') : '尚無審核紀錄。'}</p>
        </div>
        {review && (
          <div className="text-sm">
            <h3 className="mb-1.5 font-semibold">該次審核意見</h3>
            <p className="whitespace-pre-wrap wrap-anywhere">{review.opinion || '未填寫審核意見。'}</p>
          </div>
        )}
      </div>
    </TaskDialog>
  )
}

export function TaskDetails({
  task,
  notice,
  onClose,
  onStart,
  onSubmit,
}: {
  task: Task
  /** 任務不能異動的原因（例如專案已封存）；顯示在最上面 */
  notice?: string
  onClose: () => void
  onStart?: () => Promise<TaskActionResult>
  onSubmit?: () => void
}) {
  const [error, setError] = useState('')
  const { pending, run } = usePendingTaskWrite()
  const submission = task.submissions.at(-1)
  return (
    <TaskDialog
      title="任務詳情"
      onClose={() => {
        if (!pending) onClose()
      }}
      footer={
        <>
          <TaskButton disabled={pending} onClick={onClose}>
            關閉
          </TaskButton>
          {onStart && task.status === 'todo' && (
            <TaskButton
              tone="primary"
              requiresStorage
              disabled={pending}
              onClick={async () => {
                const result = await run(onStart)
                if (result) setError(result.ok || result.code === 'unreadable' ? '' : result.message)
              }}
            >
              開始執行
            </TaskButton>
          )}
          {onSubmit && task.status === 'inProgress' && (
            <TaskButton tone="primary" onClick={onSubmit}>
              提交任務成果
            </TaskButton>
          )}
          {onSubmit && task.status === 'returned' && (
            <TaskButton tone="primary" onClick={onSubmit}>
              重新提交成果
            </TaskButton>
          )}
        </>
      }
    >
      <div className="grid gap-4">
        {notice && (
          <p role="note" className="rounded-sm border border-line bg-paper-soft p-3 text-sm text-ink-2">
            {notice}
          </p>
        )}
        <div>
          <TaskStatusTag status={task.status} />
        </div>
        <TaskFacts task={task} />
        {task.description && (
          <div className="text-sm">
            <h3 className="mb-1.5 font-semibold">說明</h3>
            <p className="rounded-sm bg-paper-soft p-3 whitespace-pre-wrap wrap-anywhere">{task.description}</p>
          </div>
        )}
        {task.returnReason && (
          <div className="rounded-sm border border-warning/30 bg-warning/5 p-3 text-sm">
            <h3 className="mb-1.5 font-semibold text-warning">退回原因</h3>
            <p className="whitespace-pre-wrap wrap-anywhere">{task.returnReason}</p>
          </div>
        )}
        {submission && <TaskResult submission={submission} />}
        {task.status === 'completed' && submission?.review?.opinion && (
          <div className="text-sm">
            <h3 className="mb-1.5 font-semibold">審核意見</h3>
            <p className="whitespace-pre-wrap wrap-anywhere">{submission.review.opinion}</p>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-warning">
            {error}
          </p>
        )}
      </div>
    </TaskDialog>
  )
}
