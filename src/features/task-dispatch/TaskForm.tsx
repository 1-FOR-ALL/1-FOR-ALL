import { useContext, useId, useState, type ReactNode } from 'react'
import { FieldError } from '../../components/ui/FieldError'
import { TextArea } from '../../components/ui/TextArea'
import { TextField } from '../../components/ui/TextField'
import type { TaskWorkspace } from './access'
import { validateTaskDraft, type ActionField, type ManagerStatusChange, type TaskActionResult } from './actions'
import { assignableEmployees, assigneeSuffix, findTaskUser, projectName } from './directory'
import { TASK_KIND_LABELS, TASK_STATUSES, TASK_STATUS_LABELS, type Task, type TaskDraft, type TaskKind, type TaskStatus } from './model'
import { taskDraftFor } from './projectScope'
import { TaskStorageRecovery } from './storageRecovery'
import { TaskButton, TaskConfirmation, TaskDialog } from './TaskDialog'
import { TaskStatusTag } from './TaskList'
import { usePendingTaskWrite } from './write'

/** 表單需要的範圍：任務所屬的部門和這個部門可以選的專案（主管是自己的部門；管理員編輯時是任務的部門） */
export type TaskFormScope = Pick<Extract<TaskWorkspace, { role: 'manager' }>, 'department' | 'projects'>
export const taskInputClass = 'w-full min-w-0 rounded-sm border border-line bg-white px-3 py-1.5 text-sm text-ink'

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
  currentTask,
  onRefresh,
  onClose,
  onSaved,
  onSave,
  resultAction,
  lockedProjectId,
}: {
  workspace: TaskFormScope
  task?: Task
  /** 新增任務時把任務類型固定為專案任務、所屬專案固定為這個專案（專案頁的任務分頁用） */
  lockedProjectId?: string
  currentTask?: Task
  onRefresh?: (task: Task) => void
  onClose: () => void
  onSaved: () => void
  onSave: (draft: TaskDraft, transition?: ManagerStatusChange) => Promise<TaskActionResult>
  resultAction?: { label: string; onOpen: () => void }
}) {
  const id = useId()
  const recovery = useContext(TaskStorageRecovery)
  const initial = taskDraftFor(task, lockedProjectId)
  const projectLocked = !task && Boolean(lockedProjectId)
  // 從專案頁新增時類型和專案已固定，不能選就不顯示下拉箭頭
  const lockedSelectClass = projectLocked ? `${taskInputClass} appearance-none` : taskInputClass
  const [draft, setDraft] = useState(() => initial)
  const [error, setError] = useState<Extract<TaskActionResult, { ok: false }>>()
  const [step, setStep] = useState<'form' | 'discard' | 'confirmCreate'>('form')
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'todo')
  const [reason, setReason] = useState(task?.returnReason ?? '')
  const { pending, run } = usePendingTaskWrite()
  const fieldsChanged = (Object.keys(initial) as (keyof TaskDraft)[]).some((field) => initial[field] !== draft[field])
  const changedTask = task && currentTask && currentTask.revision !== task.revision ? currentTask : undefined
  const unavailable = Boolean(task && !currentTask && !recovery)
  const reassigned = Boolean(task && draft.assigneeId !== task.assigneeId)

  function refreshDraft(latest: Task) {
    if (!task) return
    const latestDraft = taskDraftFor(latest)
    const projectChanged = draft.kind !== initial.kind || draft.projectId !== initial.projectId
    setDraft({
      title: draft.title === initial.title ? latestDraft.title : draft.title,
      description: draft.description === initial.description ? latestDraft.description : draft.description,
      assigneeId: draft.assigneeId === initial.assigneeId ? latestDraft.assigneeId : draft.assigneeId,
      deadline: draft.deadline === initial.deadline ? latestDraft.deadline : draft.deadline,
      kind: projectChanged ? draft.kind : latestDraft.kind,
      projectId: projectChanged ? draft.projectId : latestDraft.projectId,
    })
    if (status === task.status) setStatus(latest.status)
    if (reason === (task.returnReason ?? '')) setReason(latest.returnReason ?? '')
    setError(undefined)
    onRefresh?.(latest)
  }

  // 負責人候選：部門員工；專案任務再加上該專案成員裡其他部門的員工、主管和管理員
  const employeesFor = (target: Pick<TaskDraft, 'kind' | 'projectId'>) =>
    assignableEmployees(workspace.department, target.kind === 'project' && target.projectId ? target.projectId : null)
  const candidates = employeesFor(draft)
  // 既有任務沒換專案時，原負責人即使已不在候選裡（專案換部門、成員被移出）也保留在選單，才能只改其他欄位
  const keepsProject =
    task !== undefined && draft.kind === task.kind && (draft.kind === 'project' ? draft.projectId : null) === task.projectId
  const currentAssignee = keepsProject ? findTaskUser(task.assigneeId) : undefined
  const employees =
    currentAssignee && !candidates.some((employee) => employee.id === currentAssignee.id) ? [...candidates, currentAssignee] : candidates
  // 既有任務的專案換到其他部門後不在部門專案清單裡，仍要顯示在選單
  const currentProjectName = task?.projectId ? projectName(task.projectId) : null
  const projectOptions =
    task?.projectId && currentProjectName && !workspace.projects.some((project) => project.id === task.projectId)
      ? [...workspace.projects, { id: task.projectId, name: currentProjectName }]
      : workspace.projects

  function update<K extends keyof TaskDraft>(field: K, value: TaskDraft[K]) {
    setDraft((previous) => {
      const next = { ...previous, [field]: value }
      // 換了類型或專案後，原本選的人不在候選裡就清掉
      if ((field === 'kind' || field === 'projectId') && !employeesFor(next).some((employee) => employee.id === next.assigneeId)) {
        next.assigneeId = null
      }
      return next
    })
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
    const assignee = employees.find((employee) => employee.id === draft.assigneeId)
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
  const resultDisabled = fieldsChanged || status !== task?.status || reason !== (task?.returnReason ?? '')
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
              disabled={pending || resultDisabled || Boolean(changedTask) || unavailable}
              title={resultDisabled ? '請先儲存或還原未儲存的變更，再開啟成果' : undefined}
            >
              {resultAction.label}
            </TaskButton>
          )}
          <TaskButton className="sm:min-w-[102px]" disabled={pending} onClick={closeForm}>
            取消
          </TaskButton>
          <TaskButton
            className="sm:min-w-[102px]"
            tone="primary"
            type="submit"
            form={id}
            requiresStorage
            disabled={pending || Boolean(changedTask) || unavailable}
          >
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
          if (recovery || changedTask || unavailable) return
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
          else setError(result.code === 'unreadable' ? undefined : result)
        }}
      >
        {changedTask && (
          <div className="grid justify-items-start gap-2 rounded border border-warning/30 bg-warning/5 p-3 text-sm">
            <p role="alert">
              其他分頁更新了這筆任務，目前狀態為「{TASK_STATUS_LABELS[changedTask.status]}」。
              同一欄位有兩邊的變更時會保留草稿的值，請檢查合併後的內容再儲存。
            </p>
            <TaskButton onClick={() => refreshDraft(changedTask)}>載入新版並保留草稿</TaskButton>
          </div>
        )}
        {unavailable && (
          <p role="alert" className="text-sm text-warning">
            這筆任務已無法存取。你可以複製草稿內容。
          </p>
        )}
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
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.name}
                  {assigneeSuffix(employee, workspace.department)}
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
                value={reassigned && task.status !== 'pendingReview' ? 'todo' : status}
                disabled={reassigned && task.status !== 'pendingReview'}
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
              disabled={projectLocked}
              onChange={(event) => update('kind', event.target.value as TaskKind)}
              className={lockedSelectClass}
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
                disabled={projectLocked}
                aria-invalid={Boolean(fieldError('projectId'))}
                onChange={(event) => update('projectId', event.target.value)}
                className={lockedSelectClass}
              >
                <option value="">選擇所屬專案</option>
                {projectOptions.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </TaskField>
          )}
        </div>
        {reassigned && <p className="text-sm text-ink-2">改派後，新負責人會從「待執行」開始。</p>}
        {task && !reassigned && status === 'returned' && (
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
        {error && !error.field && !changedTask && !unavailable && (
          <p role="alert" className="text-sm text-warning">
            {error.message}
          </p>
        )}
      </form>
    </TaskDialog>
  )
}
