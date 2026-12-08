import { useId, useState, type ReactNode } from 'react'
import { FieldError } from '../../components/ui/FieldError'
import { TextArea } from '../../components/ui/TextArea'
import { TextField } from '../../components/ui/TextField'
import type { TaskWorkspace } from './access'
import { validateTaskDraft, type ActionField, type ManagerStatusChange, type TaskActionResult } from './actions'
import { TASK_KIND_LABELS, TASK_STATUSES, TASK_STATUS_LABELS, type Task, type TaskDraft, type TaskKind, type TaskStatus } from './model'
import { TaskButton, TaskConfirmation, TaskDialog } from './TaskDialog'
import { TaskStatusTag } from './TaskList'
import { usePendingTaskWrite } from './write'

type ManagerWorkspace = Extract<TaskWorkspace, { role: 'manager' }>
export const taskInputClass = 'w-full min-w-0 rounded-sm border border-line bg-white px-3 py-1.5 text-sm text-ink'

function draftFor(task?: Task): TaskDraft {
  return {
    title: task?.title ?? '',
    description: task?.description ?? '',
    assigneeId: task?.assigneeId ?? null,
    deadline: task?.deadline ?? '',
    kind: task?.kind ?? 'general',
    projectId: task?.projectId ?? '',
  }
}

export function TaskField({
  label,
  required,
  error,
  children,
}: {
  label: string
  required?: boolean
  error?: string
  children: ReactNode
}) {
  return (
    <div className="grid min-w-0 gap-1">
      <label className="grid gap-1 text-sm">
        <span className="font-semibold">
          {label}
          {required && <span className="text-warning"> *</span>}
        </span>
        {children}
      </label>
      {error && <FieldError>{error}</FieldError>}
    </div>
  )
}

export function TaskForm({
  workspace,
  task,
  onClose,
  onSaved,
  onSave,
  resultAction,
}: {
  workspace: ManagerWorkspace
  task?: Task
  onClose: () => void
  onSaved: () => void
  onSave: (draft: TaskDraft, transition?: ManagerStatusChange) => Promise<TaskActionResult>
  resultAction?: { label: string; onOpen: () => void }
}) {
  const id = useId()
  const [initial] = useState(() => draftFor(task))
  const [draft, setDraft] = useState(initial)
  const [error, setError] = useState<Extract<TaskActionResult, { ok: false }>>()
  const [step, setStep] = useState<'form' | 'discard' | 'confirmCreate'>('form')
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'todo')
  const [reason, setReason] = useState(task?.returnReason ?? '')
  const { pending, run } = usePendingTaskWrite()
  const fieldsChanged = (Object.keys(initial) as (keyof TaskDraft)[]).some((field) => initial[field] !== draft[field])

  function update<K extends keyof TaskDraft>(field: K, value: TaskDraft[K]) {
    setDraft((previous) => ({ ...previous, [field]: value }))
    if (error?.field === field) setError(undefined)
  }

  function closeForm() {
    if (pending) return
    if (!task && fieldsChanged) {
      setStep('discard')
    } else {
      onClose()
    }
  }

  if (step === 'discard') {
    return (
      <TaskDialog
        title="放棄新增任務？"
        onClose={() => setStep('form')}
        footer={
          <>
            <TaskButton onClick={() => setStep('form')}>繼續編輯</TaskButton>
            <TaskButton tone="danger" onClick={onClose}>
              放棄
            </TaskButton>
          </>
        }
      >
        <p className="text-sm text-ink-2">已填寫的內容將不會保留。</p>
      </TaskDialog>
    )
  }

  if (step === 'confirmCreate') {
    const assignee = workspace.employees.find((employee) => employee.id === draft.assigneeId)
    return (
      <TaskConfirmation
        title="確定建立？"
        label="確定建立"
        onCancel={() => setStep('form')}
        onConfirm={() => onSave(draft)}
        onSuccess={onSaved}
      >
        <p className="text-sm wrap-anywhere">
          任務「{draft.title.trim()}」將指派給 {assignee?.name}。
        </p>
      </TaskConfirmation>
    )
  }

  const fieldError = (field: ActionField) => (error?.field === field ? error.message : undefined)
  const resultDisabled = fieldsChanged || status !== task?.status
  return (
    <TaskDialog
      title={task ? '任務詳情' : '新增任務'}
      onClose={closeForm}
      footer={
        <>
          {resultAction && (
            <TaskButton
              className="mr-auto"
              onClick={resultAction.onOpen}
              disabled={pending || resultDisabled}
              title={resultDisabled ? '請先儲存或還原未儲存的變更，再開啟成果' : undefined}
            >
              {resultAction.label}
            </TaskButton>
          )}
          <TaskButton className="sm:min-w-[102px]" disabled={pending} onClick={closeForm}>
            取消
          </TaskButton>
          <TaskButton className="sm:min-w-[102px]" tone="primary" type="submit" form={id} disabled={pending}>
            {task ? '儲存' : '建立'}
          </TaskButton>
        </>
      }
    >
      <form
        id={id}
        noValidate
        inert={pending}
        className="grid gap-3"
        onSubmit={async (event) => {
          event.preventDefault()
          if (!task) {
            const result = validateTaskDraft(draft, workspace.department)
            if (result.ok) {
              setError(undefined)
              setStep('confirmCreate')
            } else {
              setError(result)
            }
            return
          }
          const result = await run(() => onSave(draft, { status, reason }))
          if (!result) return
          if (result.ok) onSaved()
          else setError(result)
        }}
      >
        <TextField
          label={
            <>
              任務名稱<span className="text-warning"> *</span>
            </>
          }
          name="title"
          required
          value={draft.title}
          error={fieldError('title')}
          onChange={(event) => update('title', event.target.value)}
          placeholder="請輸入任務名稱"
        />
        <TextArea
          label="說明"
          name="description"
          value={draft.description}
          onChange={(event) => update('description', event.target.value)}
          className="[&_textarea]:h-16"
          placeholder="請輸入任務說明"
        />
        <div className="grid gap-3 min-[480px]:grid-cols-2">
          <TaskField label="負責人" required error={fieldError('assigneeId')}>
            <select
              name="assigneeId"
              required
              value={draft.assigneeId ?? ''}
              aria-invalid={Boolean(fieldError('assigneeId'))}
              onChange={(event) => update('assigneeId', event.target.value ? Number(event.target.value) : null)}
              className={taskInputClass}
            >
              <option value="">選擇負責人</option>
              {workspace.employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.name}
                </option>
              ))}
            </select>
          </TaskField>

          <TextField
            label="截止日"
            name="deadline"
            type="date"
            value={draft.deadline}
            error={fieldError('deadline')}
            onChange={(event) => update('deadline', event.target.value)}
          />
          {task ? (
            <TaskField label="狀態" error={fieldError('status')}>
              <select
                name="status"
                value={status}
                aria-invalid={Boolean(fieldError('status'))}
                onChange={(event) => {
                  setStatus(event.target.value as TaskStatus)
                  setError(undefined)
                }}
                className={taskInputClass}
              >
                {TASK_STATUSES.map((option) => {
                  const disabled =
                    option === 'pendingReview'
                      ? task.status !== 'pendingReview'
                      : task.status === 'pendingReview' && (option === 'completed' || option === 'returned')
                  return (
                    <option key={option} value={option} disabled={disabled}>
                      {TASK_STATUS_LABELS[option]}
                    </option>
                  )
                })}
              </select>
            </TaskField>
          ) : (
            <div className="grid min-w-0 gap-1 text-sm">
              <span className="font-semibold">狀態</span>
              <div className="flex min-h-[34px] items-center">
                <TaskStatusTag status="todo" />
              </div>
            </div>
          )}
          <TaskField label="任務類型" error={fieldError('kind')}>
            <select
              name="kind"
              value={draft.kind}
              onChange={(event) => update('kind', event.target.value as TaskKind)}
              className={taskInputClass}
            >
              {Object.entries(TASK_KIND_LABELS).map(([kind, label]) => (
                <option key={kind} value={kind}>
                  {label}
                </option>
              ))}
            </select>
          </TaskField>
          {draft.kind === 'project' && (
            <TaskField label="所屬專案" required error={fieldError('projectId')}>
              <select
                name="projectId"
                required
                value={draft.projectId}
                aria-invalid={Boolean(fieldError('projectId'))}
                onChange={(event) => update('projectId', event.target.value)}
                className={taskInputClass}
              >
                <option value="">選擇所屬專案</option>
                {workspace.projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </TaskField>
          )}
        </div>
        {task && status === 'returned' && (
          <TextArea
            label={
              <>
                退回原因<span className="text-warning"> *</span>
              </>
            }
            name="reason"
            required
            value={reason}
            error={fieldError('reason')}
            className="[&_textarea]:h-16"
            onChange={(event) => {
              setReason(event.target.value)
              setError(undefined)
            }}
          />
        )}
        {error && !error.field && (
          <p role="alert" className="text-sm text-warning">
            {error.message}
          </p>
        )}
      </form>
    </TaskDialog>
  )
}
