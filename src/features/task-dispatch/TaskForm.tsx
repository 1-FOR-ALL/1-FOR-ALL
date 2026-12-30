import { useContext, useId, useState, useEffect, type ReactNode, type ComponentProps } from 'react'
import { FieldError } from '../../components/ui/FieldError'
import { TextArea } from '../../components/ui/TextArea'
import { TextField } from '../../components/ui/TextField'
import { ApiError } from '../../lib/api/client'
import { taskOptions } from './taskApi'
import type { TaskOptions } from './model'
import type { TaskWorkspace } from './access'
import { validateTaskDraft, type ActionField, type ManagerStatusChange, type TaskActionResult } from './actions'
import { assignableEmployees, assigneeSuffix, findTaskUser, projectName } from './directory'
import { TASK_KIND_LABELS, TASK_STATUSES, TASK_STATUS_LABELS, type Task, type TaskDraft, type TaskKind, type TaskStatus } from './model'
import { taskDraftFor } from './projectScope'
import { TaskStorageRecovery } from './storageRecovery'
import { TaskButton, TaskConfirmation, TaskDialog } from './TaskDialog'
import { useDraftGuard } from './useDraftGuard'
import { TaskFacts } from './TaskDetails'
import { TaskStatusTag } from './TaskList'
import { usePendingTaskWrite } from './write'

/** 表單需要的範圍：任務所屬的部門和這個部門可以選的專案（主管是自己的部門；管理員編輯時是任務的部門） */
export type TaskFormScope = Pick<Extract<TaskWorkspace, { role: 'manager' }>, 'department' | 'projects'> & { options?: TaskOptions }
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

export function TaskForm(props: ComponentProps<typeof TaskEditor>) {
  const task = props.task
  if (!task?.remote) return <TaskEditor {...props} />
  return <EditOptions key={task.id} {...props} task={task} />
}

function EditOptions(props: ComponentProps<typeof TaskEditor> & { task: Task }) {
  const { task, onClose } = props
  const recovery = useContext(TaskStorageRecovery)
  const [loaded, setLoaded] = useState<{ revision: number; attempt: number; options: TaskOptions }>()
  const [failedRevision, setFailedRevision] = useState<number>()
  const [attempt, setAttempt] = useState(0)
  const failed = failedRevision === task.revision
  function retry() {
    setFailedRevision(undefined)
    setAttempt((value) => value + 1)
  }
  useEffect(() => {
    const controller = new AbortController()
    taskOptions(task.department, task.id, controller.signal).then(
      (options) => {
        if (!controller.signal.aborted) setLoaded({ revision: task.revision, attempt, options })
      },
      (error) => {
        if (controller.signal.aborted) return
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          setLoaded((previous) => previous && { ...previous, options: { employees: [], projects: [] } })
        }
        setFailedRevision(task.revision)
      },
    )
    return () => controller.abort()
  }, [task.id, task.department, task.revision, attempt])
  if (!loaded) {
    const latest = props.currentTask
    const action = latest && latest.revision === task.revision ? props.resultAction : undefined
    return (
      <TaskDialog
        title="任務詳情"
        onClose={onClose}
        footer={
          <>
            {action && (
              <TaskButton requiresStorage onClick={action.onOpen}>
                {action.label}
              </TaskButton>
            )}
            {failed && latest && <TaskButton onClick={retry}>重試載入編輯選項</TaskButton>}
            <TaskButton onClick={onClose}>關閉</TaskButton>
          </>
        }
      >
        <div className="grid gap-4">
          {failed ? <p role="alert">無法載入負責人與專案，暫時無法編輯。</p> : <p role="status">正在載入負責人與專案。</p>}
          {latest && <TaskFacts task={latest} />}
        </div>
      </TaskDialog>
    )
  }
  // 合併新版期間保留同一份草稿，等這個版本的選項就緒後才能儲存。
  const { options } = loaded
  const refreshing = loaded.revision !== task.revision || loaded.attempt !== attempt
  const optionRecovery = failed
    ? { message: '無法載入最新負責人與專案，請重試。', reload: retry }
    : { message: '正在更新負責人與專案。' }
  return (
    <TaskStorageRecovery.Provider value={recovery ?? (refreshing ? optionRecovery : null)}>
      <TaskEditor {...props} onReloadOptions={retry} workspace={{ department: task.department, projects: options.projects, options }} />
    </TaskStorageRecovery.Provider>
  )
}

type RejectedAssignment = Pick<TaskDraft, 'projectId' | 'assigneeId'> & {
  field: 'projectId' | 'assigneeId'
  message: string
}

function TaskEditor({
  workspace,
  task,
  currentTask,
  onRefresh,
  onReloadOptions,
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
  onReloadOptions?: () => void
  onClose: () => void
  onSaved: () => void
  onSave: (draft: TaskDraft, transition?: ManagerStatusChange) => Promise<TaskActionResult>
  resultAction?: { label: string; onOpen: () => void }
}) {
  const id = useId()
  const recovery = useContext(TaskStorageRecovery)
  const initial = taskDraftFor(task, lockedProjectId)
  // 待審核時不能改派，切換候選範圍也可能把跨部門負責人清空。
  const isRemotePending = (target?: Task) => Boolean(target?.remote && target.status === 'pendingReview')
  const assignmentLocked = isRemotePending(task) || isRemotePending(currentTask)
  const [draft, setDraft] = useState(() => initial)
  const [error, setError] = useState<Extract<TaskActionResult, { ok: false }>>()
  const [step, setStep] = useState<'form' | 'confirmCreate' | 'creating'>('form')
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'todo')
  const [reason, setReason] = useState(task?.returnReason ?? '')
  const [previousReasons, setPreviousReasons] = useState<{ revision: number; text: string }[]>([])
  const [rejections, setRejections] = useState<RejectedAssignment[]>([])
  const { pending, run } = usePendingTaskWrite()
  const fieldsChanged = (Object.keys(initial) as (keyof TaskDraft)[]).some((field) => initial[field] !== draft[field])
  const reasonChanged = status === 'returned' && reason !== (task?.returnReason ?? '')
  const dirty = fieldsChanged || Boolean(task && (status !== task.status || reasonChanged || previousReasons.length))
  const changedTask = task && currentTask && currentTask.revision !== task.revision ? currentTask : undefined
  const unavailable = Boolean(task && !currentTask && !recovery)
  const reassigned = Boolean(task && draft.assigneeId !== task.assigneeId)
  const effectiveStatus = reassigned && task?.status !== 'pendingReview' ? 'todo' : status

  function refreshDraft(latest: Task) {
    if (!task) return
    const latestDraft = taskDraftFor(latest)
    const lockAssignment = isRemotePending(latest)
    // 保留本地調整的所屬範圍。待審任務須等新版選項載入後再判斷資格。
    const projectChanged = draft.kind !== initial.kind || draft.projectId !== initial.projectId
    setDraft({
      title: draft.title === initial.title ? latestDraft.title : draft.title,
      description: draft.description === initial.description ? latestDraft.description : draft.description,
      assigneeId: lockAssignment || draft.assigneeId === initial.assigneeId ? latestDraft.assigneeId : draft.assigneeId,
      deadline: draft.deadline === initial.deadline ? latestDraft.deadline : draft.deadline,
      kind: projectChanged ? draft.kind : latestDraft.kind,
      projectId: projectChanged ? draft.projectId : latestDraft.projectId,
    })
    // 同一位負責人重新送審後也算新一輪，舊狀態和退回意見不能沿用。
    const assigneeChanged = latest.assigneeId !== task.assigneeId
    const submissionChanged = latest.submissions.at(-1)?.id !== task.submissions.at(-1)?.id
    const useLatestStatus = assigneeChanged || submissionChanged || lockAssignment || status === task.status
    const mergedStatus = useLatestStatus ? latest.status : status
    setStatus(mergedStatus)
    // 新版不再適用的退回意見只供複製，不可寫入新一輪審核。
    const keepReason = !assigneeChanged && !submissionChanged && mergedStatus === 'returned' && reasonChanged
    if (!keepReason) {
      if (reasonChanged && reason.trim()) {
        setPreviousReasons((items) => [...items, { revision: task.revision, text: reason }])
      }
      setReason(latest.returnReason ?? '')
    }
    // 新版已實際採用的指派以伺服器為準，其他被拒絕的組合仍不可重送。
    setRejections((items) =>
      items.filter(
        (item) => item.projectId !== latestDraft.projectId || (item.field === 'assigneeId' && item.assigneeId !== latestDraft.assigneeId),
      ),
    )
    setError(undefined)
    onRefresh?.(latest)
  }

  // 負責人候選：部門員工；專案任務再加上該專案成員裡其他部門的員工、主管和管理員
  const employeesFor = (target: Pick<TaskDraft, 'kind' | 'projectId'>) =>
    assignableEmployees(workspace.department, target.kind === 'project' && target.projectId ? target.projectId : null, workspace.options)
  const candidates = employeesFor(draft)
  // 既有任務沒換專案時，原負責人即使已不在候選裡（專案換部門、成員被移出）也保留在選單，才能只改其他欄位
  const keepsProject =
    task !== undefined && draft.kind === task.kind && (draft.kind === 'project' ? draft.projectId : null) === task.projectId
  const currentAssignee = keepsProject
    ? task.remote
      ? { id: task.assigneeId, name: task.remote.assigneeName, role: 'employee', department: null }
      : findTaskUser(task.assigneeId)
    : undefined
  const employees =
    currentAssignee && !candidates.some((employee) => employee.id === currentAssignee.id) ? [...candidates, currentAssignee] : candidates

  const nameCounts = new Map<string, number>()
  for (const { name } of employees) nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1)
  function employeeLabel(employee: (typeof employees)[number]) {
    const suffix = assigneeSuffix(employee, workspace.department)
    return employee.name + suffix + (nameCounts.get(employee.name) === 1 ? '' : '（ID ' + employee.id + '）')
  }

  // 既有任務的專案換到其他部門後不在部門專案清單裡，仍要顯示在選單
  const currentProjectName = task?.remote ? task.remote.projectName : task?.projectId ? projectName(task.projectId) : null
  const projectOptions =
    task?.projectId && currentProjectName && !workspace.projects.some((project) => project.id === task.projectId)
      ? [...workspace.projects, { id: task.projectId, name: currentProjectName }]
      : workspace.projects

  // 待審核仍可調整所屬專案，但目的地必須允許既有負責人。
  function acceptsAssignee(projectId: string | null, assigneeId = draft.assigneeId) {
    if (task && projectId === task.projectId && assigneeId === task.assigneeId) return true
    const target = { kind: projectId ? 'project' : 'general', projectId: projectId ?? '' } as const
    return employeesFor(target).some((employee) => employee.id === assigneeId)
  }
  // 載入新版時保留本地選擇，只有新版名單已到且不再符合資格時才復原指派。
  if (task && isRemotePending(task) && !recovery && !unavailable && !changedTask && !keepsProject) {
    const missingProject = draft.kind === 'project' && draft.projectId && !workspace.projects.some((project) => project.id === draft.projectId)
    if (missingProject || !acceptsAssignee(draft.projectId || null, task.assigneeId)) {
      setDraft({ ...draft, kind: task.kind, projectId: task.projectId ?? '', assigneeId: task.assigneeId })
      setError({ ok: false, code: 'validation', message: '候選名單已更新，已還原新版任務的所屬範圍與負責人，其他草稿已保留。' })
    }
  }
  const projectLocked = !task && Boolean(lockedProjectId)
  const kindLocked = projectLocked || (assignmentLocked && !acceptsAssignee(draft.kind === 'project' ? null : draft.projectId || null))
  const projectSelectLocked =
    projectLocked || (assignmentLocked && !projectOptions.some((project) => project.id !== draft.projectId && acceptsAssignee(project.id)))

  function update<K extends keyof TaskDraft>(field: K, value: TaskDraft[K]) {
    setDraft((previous) => {
      const next = { ...previous, [field]: value }
      // 一般任務沒有專案，隱藏的舊選項不能算成草稿變更或覆蓋其他分頁的指派。
      if (field === 'kind' && next.kind === 'general') next.projectId = ''
      // 換了類型或專案後，原本選的人不在候選裡就清掉
      if (field === 'kind' || field === 'projectId') {
        if (acceptsAssignee(next.projectId || null, next.assigneeId)) return next
        if (assignmentLocked) return previous
        next.assigneeId = null
      }
      return next
    })
    const scopeChanged = field === 'kind' || field === 'projectId'
    const assignmentError = error?.field === 'assigneeId' || error?.field === 'projectId'
    if (error?.field === field || (scopeChanged && assignmentError) || (error?.code === 'validation' && !error.field)) setError(undefined)
  }

  const { confirmDiscard, continueEditing, discardDraft, requestCancel } = useDraftGuard(
    dirty && error?.code !== 'unconfirmed',
    pending || step === 'creating',
    onClose,
  )

  if (confirmDiscard) {
    return (
      <TaskDialog
        title={task ? '放棄編輯任務？' : '放棄新增任務？'}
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
        <p className="text-sm text-ink-2">已填寫的內容將不會保留。</p>
      </TaskDialog>
    )
  }

  if (error?.code === 'unconfirmed') {
    return (
      <TaskDialog title="無法確認建立結果" onClose={onClose} footer={<TaskButton onClick={onClose}>返回任務清單</TaskButton>}>
        <p role="alert" className="text-sm">
          {error.message}
        </p>
        <p className="mt-2 text-sm wrap-anywhere">任務「{draft.title.trim()}」</p>
      </TaskDialog>
    )
  }

  // 名單可能尚未同步。新增與編輯都要記住被拒的指派，避免只改其他欄位就重送。
  function handleSaveFailure(result: Extract<TaskActionResult, { ok: false }>) {
    const { field, message } = result
    if (field !== 'assigneeId' && field !== 'projectId') {
      if (task || result.code === 'unconfirmed') setError(result.code === 'unreadable' ? undefined : result)
      return
    }
    setError(undefined)
    setRejections((items) => [...items, { field, message, projectId: draft.projectId, assigneeId: draft.assigneeId }])
    onReloadOptions?.()
  }

  const rejection = rejections.find(
    (item) => item.projectId === draft.projectId && (item.field === 'projectId' || item.assigneeId === draft.assigneeId),
  )

  if (step === 'confirmCreate' || step === 'creating') {
    const validation = validateTaskDraft(draft, workspace.department, undefined, workspace.options)
    const assignee = employees.find((employee) => employee.id === draft.assigneeId)
    return (
      <TaskConfirmation
        title="確定建立？"
        label="確定建立"
        disabled={Boolean(rejection) || !validation.ok || !assignee}
        onCancel={() => setStep('form')}
        onConfirm={async () => {
          setStep('creating')
          try {
            const result = await onSave(draft)
            if (!result.ok) handleSaveFailure(result)
            return result
          } finally {
            setStep('confirmCreate')
          }
        }}
        onSuccess={onSaved}
      >
        {rejection ? (
          <p className="text-sm">請按「取消」返回表單並重新選擇指派對象。</p>
        ) : validation.ok && assignee ? (
          <p className="text-sm wrap-anywhere">
            任務「{draft.title.trim()}」將指派給 {employeeLabel(assignee)}。
          </p>
        ) : (
          <p role="alert" className="text-sm text-warning">
            指派名單已更新，請按「取消」返回表單。{!validation.ok && validation.message}
          </p>
        )}
      </TaskConfirmation>
    )
  }

  function fieldError(field: ActionField) {
    if (error?.field === field) return error.message
    if (rejection?.field === field) return rejection.message
  }
  return (
    <TaskDialog
      title={task ? '任務詳情' : '新增任務'}
      onClose={requestCancel}
      footer={
        <>
          {resultAction && (
            <TaskButton
              className="mr-auto"
              onClick={resultAction.onOpen}
              disabled={pending || dirty || Boolean(changedTask) || !currentTask}
              title={dirty ? '請先儲存或還原未儲存的變更，再開啟成果' : undefined}
            >
              {resultAction.label}
            </TaskButton>
          )}
          <TaskButton className="sm:min-w-[102px]" disabled={pending} onClick={requestCancel}>
            取消
          </TaskButton>
          <TaskButton
            className="sm:min-w-[102px]"
            tone="primary"
            type="submit"
            form={id}
            requiresStorage
            disabled={pending || Boolean(changedTask) || unavailable || Boolean(rejection)}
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
          if (recovery || changedTask || unavailable || rejection) return
          if (!task || workspace.options) {
            const result = validateTaskDraft(draft, workspace.department, task, workspace.options)
            if (!result.ok) {
              setError(result)
              return
            }
            if (!task) {
              setError(undefined)
              setStep('confirmCreate')
              return
            }
          }
          if (task.remote && effectiveStatus === 'returned' && !reason.trim()) {
            setError({ ok: false, code: 'validation', field: 'reason', message: '請填寫退回原因。' })
            return
          }
          const transition = { status: effectiveStatus, reason: effectiveStatus === 'returned' ? reason : '' }
          const result = await run(() => onSave(draft, transition))
          if (!result) return
          if (result.ok) onSaved()
          else handleSaveFailure(result)
        }}
      >
        {changedTask && (
          <div className="grid justify-items-start gap-2 rounded border border-warning/30 bg-warning/5 p-3 text-sm">
            <p role="alert">
              其他分頁更新了這筆任務，目前狀態為「{TASK_STATUS_LABELS[changedTask.status]}」。
              {changedTask.assigneeId !== task?.assigneeId
                ? '負責人已變更，合併時會採用新版狀態與退回原因。請先複製需要保留的意見。'
                : '同一欄位有兩邊的變更時會保留草稿的值，請檢查合併後的內容再儲存。'}
            </p>
            <TaskButton onClick={() => refreshDraft(changedTask)}>載入新版並保留草稿</TaskButton>
          </div>
        )}
        {previousReasons.map((item) => (
          <div key={item.revision} className="grid gap-1 rounded border border-warning/30 bg-warning/5 p-3 text-sm">
            <p role="alert">第 {item.revision} 版 · 合併前的退回原因僅供複製，儲存時不會送出這段意見。</p>
            <p className="whitespace-pre-wrap wrap-anywhere">{item.text}</p>
            <TaskButton
              className="justify-self-start"
              aria-label={previousReasons.length > 1 ? '清除第 ' + item.revision + ' 版的退回原因' : undefined}
              onClick={() => setPreviousReasons((items) => items.filter((entry) => entry.revision !== item.revision))}
            >
              清除舊退回原因
            </TaskButton>
          </div>
        ))}
        {unavailable && (
          <p role="alert" className="text-sm text-warning">
            這筆任務已無法編輯或管理權限已變更。請複製需要保留的草稿內容。
          </p>
        )}
        <TextField
          label={
            <>
              任務名稱<span className="text-warning"> *</span>
            </>
          }
          name="title"
          maxLength={workspace.options ? 100 : undefined}
          required
          value={draft.title}
          error={fieldError('title')}
          onChange={(event) => update('title', event.target.value)}
          placeholder="請輸入任務名稱"
        />
        <TextArea
          label="說明"
          name="description"
          maxLength={workspace.options ? 2000 : undefined}
          value={draft.description}
          onChange={(event) => update('description', event.target.value)}
          className="[&_textarea]:h-16"
          placeholder="請輸入任務說明"
        />
        <div className="grid gap-3 min-[480px]:grid-cols-2">
          <TaskField label="負責人" required error={fieldError('assigneeId')}>
            <select
              name="assigneeId"
              disabled={assignmentLocked}
              required
              value={draft.assigneeId ?? ''}
              aria-invalid={Boolean(fieldError('assigneeId'))}
              onChange={(event) => update('assigneeId', event.target.value ? Number(event.target.value) : null)}
              className={taskInputClass}
            >
              <option value="">選擇負責人</option>
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employeeLabel(employee)}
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
                value={effectiveStatus}
                disabled={assignmentLocked || (reassigned && task.status !== 'pendingReview')}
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
              disabled={kindLocked}
              onChange={(event) => update('kind', event.target.value as TaskKind)}
              className={kindLocked ? `${taskInputClass} appearance-none` : taskInputClass}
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
                disabled={projectSelectLocked}
                aria-invalid={Boolean(fieldError('projectId'))}
                onChange={(event) => update('projectId', event.target.value)}
                className={projectSelectLocked ? `${taskInputClass} appearance-none` : taskInputClass}
              >
                <option disabled={assignmentLocked} value="">
                  選擇所屬專案
                </option>
                {projectOptions.map((project) => (
                  <option key={project.id} value={project.id} disabled={assignmentLocked && !acceptsAssignee(project.id)}>
                    {project.name}
                  </option>
                ))}
              </select>
            </TaskField>
          )}
        </div>
        {assignmentLocked && <p className="text-sm text-ink-2">任務待審核，請先完成審核再變更負責人。只能選擇原負責人可參與的專案。</p>}
        {reassigned && <p className="text-sm text-ink-2">改派後，新負責人會從「待執行」開始。</p>}
        {task && !reassigned && status === 'returned' && (
          <TextArea
            label={
              <>
                退回原因<span className="text-warning"> *</span>
              </>
            }
            name="reason"
            maxLength={workspace.options ? 1000 : undefined}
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
