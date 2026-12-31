import { useContext, useState } from 'react'
import { Plus } from 'lucide-react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { ContentTabs } from '../../components/ui/ContentTabs'
import { isApiEnabled } from '../../lib/api/client'
import { useProjects } from '../projects/api'
import { assignedTask, taskForActor, type TaskWorkspace } from './access'
import { ARCHIVED_TASK_NOTICE, departmentProjects, taskLocked } from './directory'
import { createTask, deleteTask, reviewTask, startTask, submitTask, updateTask, type TaskActionResult } from './actions'
import type { ApiTaskStore } from './apiStore'
import { useTaskStore } from './useTaskStore'
import { pendingTaskSubmission, type Task } from './model'
import { createsTasks, managesTask, pendingTaskReviews, projectWorkspace } from './projectScope'
import { taskPaths } from './routes'
import type { TaskStore } from './storage'
import { TaskStorageRecovery } from './storageRecovery'
import { TaskButton, TaskConfirmation, TaskDialog } from './TaskDialog'
import { CompletedTaskResult, TaskDetails } from './TaskDetails'
import { TaskForm, type TaskFormScope } from './TaskForm'
import { TaskList } from './TaskList'
import { TaskReviewDialog } from './TaskReviewDialog'
import { TaskSubmissionForm } from './TaskSubmissionForm'
import { useTaskWriter } from './write'

type RequestState = 'pending' | Extract<TaskActionResult, { ok: false }>

// 任務視窗可能在請求結束前切換或重開。由頁面依任務或成果保留各自的狀態。
function useTaskRequest(key: string) {
  const [requests, setRequests] = useState<Map<string, RequestState>>(() => new Map())
  const state = requests.get(key)
  function setState(value?: RequestState) {
    setRequests((current) => {
      const next = new Map(current)
      if (value) next.set(key, value)
      else next.delete(key)
      return next
    })
  }
  return [state, setState] as const
}

type Overlay =
  | { kind: 'create' }
  | { kind: 'edit' | 'delete' | 'details' | 'submit' | 'review' | 'result'; task: Task }
  | { kind: 'success'; title: string }

/**
 * projectId：放進專案頁的任務分頁時傳入，只列出該專案的任務，不顯示頁面自己的標題和外層留白，
 * 新增任務時類型和所屬專案固定為該專案。不傳時就是 /tasks 原本的頁面。
 */
interface TaskPageProps {
  projectId?: string
  projectLabel?: string
}

export function TaskDispatchPage(props: TaskPageProps = {}) {
  return isApiEnabled() ? <TaskPage {...props} /> : <DemoTaskPage {...props} />
}

function DemoTaskPage(props: TaskPageProps) {
  useProjects()
  return <TaskPage {...props} />
}

function TaskPage({ projectId, projectLabel }: TaskPageProps) {
  const { currentUser } = useCurrentUser()
  const { store, snapshot, error, readOnly, lastSnapshot, optionsError, optionsLoading } = useTaskStore(currentUser, projectId)
  const visible = lastSnapshot ?? snapshot
  if (readOnly && !error) {
    return (
      <p className={projectId ? 'text-sm text-ink-2' : 'px-4 pt-8 text-sm text-ink-2 sm:px-8'} role="status">
        正在讀取任務資料。
      </p>
    )
  }
  return (
    <section className={projectId ? 'text-ink' : 'max-w-[1208px] px-4 pt-8 pb-10 text-ink sm:px-8'} aria-label="任務派發">
      {(error || optionsError) && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded border border-warning/30 bg-warning/5 p-3 text-sm">
          <p role="alert">{error || optionsError}</p>
          <TaskButton onClick={store.reload}>重新讀取</TaskButton>
        </div>
      )}
      <TaskStorageRecovery.Provider value={readOnly ? { message: error, reload: store.reload } : null}>
        {!(readOnly && snapshot.actor && !lastSnapshot) && (
          <TaskWorkspaceView
            key={JSON.stringify([currentUser.id, projectId])}
            workspace={projectWorkspace(visible, currentUser.id, projectId)}
            allTasks={visible.tasks}
            store={store}
            actorId={currentUser.id}
            readOnly={readOnly}
            optionsLoading={optionsLoading}
            optionsError={optionsError}
            projectId={projectId}
            projectLabel={projectLabel}
          />
        )}
      </TaskStorageRecovery.Provider>
    </section>
  )
}

function TaskWorkspaceView({
  workspace,
  allTasks,
  store,
  actorId,
  readOnly,
  optionsLoading,
  optionsError,
  projectId,
  projectLabel,
}: {
  workspace: TaskWorkspace
  allTasks: readonly Task[]
  store: TaskStore | ApiTaskStore
  actorId: number
  readOnly: boolean
  optionsLoading?: boolean
  optionsError?: string
  projectId?: string
  /** 專案頁傳入的專案名稱：專案已封存時任務派發查不到名稱，清單用這個顯示 */
  projectLabel?: string
}) {
  const [params, setParams] = useSearchParams()
  const recovery = useContext(TaskStorageRecovery)
  const manager = workspace.role === 'manager' ? workspace : undefined
  // 待審清單中的每一筆仍由後端 can_manage 決定，審完最後一筆也要保留空清單。
  const canReview = Boolean(manager) || (workspace.role === 'admin' && 'execute' in store)
  const reviewQueue = canReview && !projectId && params.get('review') === 'pending'
  const linkedId = projectId || reviewQueue ? null : params.get('task')
  // 同一份清單也可能有不同網址。確認離開後，舊表單必須隨導覽一起關閉。
  const { pathname, search } = useLocation()
  const route = projectId ? 'list' : pathname + search
  const [overlayState, setOverlayState] = useState<{ route: string; overlay?: Overlay }>({ route })
  if (overlayState.route !== route) setOverlayState({ route })

  function setOverlay(overlay: Overlay | undefined) {
    // 同頁也可能已切換到下一筆任務。只有發起操作的視窗仍在時，才能更新它。
    setOverlayState((current) => (current === overlayState ? { route, overlay } : current))
  }

  const writeTask = useTaskWriter()
  function close() {
    setOverlay(undefined)
    if (linkedId) {
      setListView(view)
      const next = new URLSearchParams(params)
      next.delete('task')
      next.delete('view')
      setParams(next, { replace: true })
    }
  }
  const admin = workspace.role === 'admin'
  // 主管和管理員的 /tasks 可以切換兩個範圍：主管是「任務管理」（部門的任務），管理員是「所有任務」（全公司，只能檢視）；
  // 另一個都是「我的任務」（指派給自己的，只能做負責人的操作）
  const scopeLabel = manager ? '任務管理' : admin ? '所有任務' : undefined
  const [listView, setListView] = useState<'manage' | 'mine'>('manage')
  const personalLink =
    linkedId &&
    workspace.mine.some((task) => task.id === linkedId) &&
    (admin || params.get('view') === 'mine' || !workspace.tasks.some((task) => task.id === linkedId))
  const view = linkedId ? (personalLink ? 'mine' : 'manage') : listView
  const myTasks = !reviewQueue && Boolean(scopeLabel) && !projectId && view === 'mine'
  const title = reviewQueue ? '待審核成果' : myTasks ? '我的任務' : (scopeLabel ?? '我的任務')
  const tasks = reviewQueue
    ? readOnly && !('execute' in store)
      ? []
      : pendingTaskReviews(allTasks, actorId)
    : myTasks
      ? workspace.mine
      : workspace.tasks
  const linkedTask = linkedId ? tasks.find((task) => task.id === linkedId) : undefined
  const overlay: Overlay | undefined = overlayState.overlay ?? (linkedTask ? { kind: 'details', task: linkedTask } : undefined)
  // 部門主管才有新增任務；放在專案頁時，專案要屬於他的部門
  const managing = !reviewQueue && !readOnly && createsTasks(workspace, { projectId, myTasks })
  // 每一筆能不能異動另外判斷，和有沒有「新增任務」無關：指派給主管或管理員的任務只有專案擁有者能管理；
  // 專案換部門後，擁有者在專案頁仍能管理既有任務。管理員只在專案頁管理；/tasks 的「所有任務」一律只能檢視
  const manages = (task: Task) =>
    !readOnly && (reviewQueue && task.remote ? task.remote.canManage : managesTask(workspace, actorId, task, { projectId, myTasks }))
  // 有「新增任務」的主管每一列都有刪除欄；其他人（管理員、專案換部門後的擁有者）只有在這個專案有他能管理的任務時才有
  const deleteColumn = managing || tasks.some(manages)
  const viewOnly = admin && !projectId && !myTasks
  const performs = (task: Task) => !readOnly && !viewOnly && assignedTask(task, actorId) && !taskLocked(task)
  // 編輯、審核、刪除的對話框只有主管和管理員會開（由 manages 決定開哪一種）
  const editor = Boolean(manager) || admin
  // 編輯表單的範圍用任務所屬的部門：主管通常就是自己的部門；管理員、以及擁有者編輯其他部門的專案任務時是任務的部門
  const formScope = (task: Task): TaskFormScope =>
    manager && manager.department === task.department
      ? manager
      : { department: task.department, projects: task.remote ? [] : departmentProjects(task.department) }
  const selected = overlay && 'task' in overlay ? overlay.task : undefined
  const visibleTask = selected ? tasks.find((task) => task.id === selected.id) : undefined
  const currentTask = readOnly ? undefined : visibleTask
  const manageableTask = currentTask && manages(currentTask) && !taskLocked(currentTask) ? currentTask : undefined
  const deleteChanged = overlay?.kind === 'delete' && manageableTask && manageableTask.revision !== overlay.task.revision
  const details = overlay?.kind === 'details' ? visibleTask : undefined
  const pendingReview = overlay?.kind === 'review' ? pendingTaskSubmission(overlay.task) : undefined
  const reviewKey = JSON.stringify([selected?.id, pendingReview?.id])
  const [reviewState, setReviewState] = useTaskRequest(reviewKey)
  const [startState, setStartState] = useTaskRequest(details?.id ?? '')

  const completedResult =
    overlay?.kind === 'result' && manageableTask?.status === 'completed' ? manageableTask.submissions.at(-1) : undefined
  const editing = overlay?.kind === 'edit' ? overlay.task : undefined
  const resultMode =
    editing && pendingTaskSubmission(editing)
      ? 'review'
      : editing?.status === 'completed' && editing.submissions.length > 0
        ? 'result'
        : undefined
  const resultAction =
    editing && resultMode
      ? {
          label: resultMode === 'review' ? '主管審核' : '檢視成果',
          onOpen: () => setOverlay({ kind: resultMode, task: editing }),
        }
      : undefined
  const optionsRecovery = optionsLoading
    ? { message: '正在讀取負責人與專案，載入後即可建立任務。' }
    : optionsError
      ? { message: optionsError, reload: store.reload }
      : null
  const createButton = managing && (
    <TaskButton tone="primary" disabled={Boolean(optionsRecovery)} onClick={() => setOverlay({ kind: 'create' })}>
      <Plus size={16} aria-hidden="true" />
      新增任務
    </TaskButton>
  )
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {/* 放在專案頁時，專案頁已經有標題區：不顯示這一列，「新增任務」改放到篩選鈕同一排 */}
      {!projectId && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[28px] leading-9 font-bold">{title}</h1>
          {reviewQueue ? (
            <Link className="font-semibold underline" to={taskPaths.home}>
              返回任務管理
            </Link>
          ) : (
            createButton
          )}
        </div>
      )}
      {scopeLabel && !projectId && !reviewQueue && (
        <ContentTabs
          label="任務範圍"
          tabs={[
            { value: 'manage', label: scopeLabel },
            { value: 'mine', label: '我的任務' },
          ]}
          value={view}
          onChange={(next) => {
            close()
            setListView(next)
          }}
        />
      )}
      {linkedId && !linkedTask && !overlay && !readOnly && (
        <div className="flex flex-wrap items-center gap-3 rounded border border-warning/30 bg-warning/5 p-3 text-sm">
          <p role="alert">找不到連結中的任務，任務可能已移除或你沒有檢視權限。</p>
          <TaskButton onClick={close}>返回任務清單</TaskButton>
        </div>
      )}
      <TaskList
        // key：切換頁籤時篩選和頁碼從頭開始
        key={reviewQueue ? 'pending-review' : myTasks ? 'mine' : 'manage'}
        tasks={tasks}
        hideStatusFilters={reviewQueue}
        onOpen={(task) => setOverlay({ kind: reviewQueue ? 'review' : manages(task) && !taskLocked(task) ? 'edit' : 'details', task })}
        onDelete={!reviewQueue && deleteColumn ? (task) => setOverlay({ kind: 'delete', task }) : undefined}
        deletable={manages}
        actions={projectId ? createButton : undefined}
        projectLabel={projectLabel}
      />
      {manager && overlay?.kind === 'create' && (
        <TaskStorageRecovery.Provider value={recovery ?? optionsRecovery}>
          <TaskForm
            workspace={manager}
            lockedProjectId={projectId}
            onClose={close}
            onSave={(draft) => writeTask((signal) => createTask(store, actorId, draft, signal))}
            onSaved={() => setOverlay({ kind: 'success', title: '任務已建立' })}
          />
        </TaskStorageRecovery.Provider>
      )}
      {editor && overlay?.kind === 'edit' && (
        <TaskForm
          workspace={formScope(overlay.task)}
          task={overlay.task}
          currentTask={manageableTask}
          onRefresh={(task) => setOverlay({ kind: 'edit', task })}
          onClose={close}
          onSave={(draft, transition) => writeTask((signal) => updateTask(store, actorId, overlay.task, draft, transition, signal))}
          onSaved={() => setOverlay({ kind: 'success', title: '儲存成功' })}
          resultAction={resultAction}
        />
      )}
      {editor && overlay?.kind === 'review' && pendingReview && (
        <TaskReviewDialog
          task={overlay.task}
          currentTask={manageableTask}
          submission={pendingReview}
          submitting={reviewState === 'pending'}
          failure={reviewState === 'pending' ? undefined : reviewState}
          onClearFailure={() => setReviewState()}
          onRefresh={(task) => {
            setReviewState()
            setOverlay({ kind: 'review', task })
          }}
          onClose={() => {
            if (reviewState !== 'pending') setReviewState()
            setOverlay(!reviewQueue && manageableTask ? { kind: 'edit', task: manageableTask } : undefined)
          }}
          onReview={async (outcome, opinion) => {
            setReviewState('pending')
            const target = { ...overlay.task, submissionId: pendingReview.id }
            const result = await writeTask((signal) => reviewTask(store, actorId, target, outcome, opinion, signal))
            setReviewState(result.ok ? undefined : result)
            return result
          }}
          onSuccess={(outcome) => {
            // 等待期間可能已重開同一份成果。只更新這筆任務的同一輪審核，保留其他視窗的草稿。
            setOverlayState((current) => {
              const open = current.overlay
              if (open?.kind !== 'review' || open.task.id !== overlay.task.id || open.task.pendingSubmissionId !== pendingReview.id) {
                return current
              }
              return { ...current, overlay: { kind: 'success', title: outcome === 'returned' ? '已退回修改' : '審核已通過' } }
            })
          }}
        />
      )}
      {editor &&
        overlay?.kind === 'result' &&
        (manageableTask && completedResult ? (
          <CompletedTaskResult
            task={manageableTask}
            submission={completedResult}
            onClose={() => setOverlay({ kind: 'edit', task: manageableTask })}
          />
        ) : (
          <TaskDialog title="任務成果" onClose={close} footer={<TaskButton onClick={close}>關閉</TaskButton>}>
            {!readOnly && <p role="alert">這筆任務已變更或你已無法檢視成果，請回清單確認。</p>}
          </TaskDialog>
        ))}
      {editor && overlay?.kind === 'delete' && (
        <TaskConfirmation
          title="刪除任務？"
          label="刪除"
          tone="danger"
          disabled={!manageableTask || Boolean(deleteChanged)}
          onCancel={close}
          onConfirm={() => writeTask((signal) => deleteTask(store, actorId, overlay.task, signal))}
          onSuccess={() => setOverlay({ kind: 'success', title: '任務已刪除' })}
        >
          {deleteChanged ? (
            <p role="alert" className="text-sm wrap-anywhere">
              任務已更新，目前名稱為「{manageableTask.title}」。請取消並重新開啟，確認新版內容後再刪除。
            </p>
          ) : (
            <p className="text-sm">確定刪除「{overlay.task.title}」任務？</p>
          )}
          {!readOnly && !manageableTask && <p role="alert">目前沒有這筆任務的管理權限，請關閉視窗。</p>}
          <p className="mt-2 text-sm text-warning">刪除後無法復原。</p>
        </TaskConfirmation>
      )}
      {details && (
        <TaskDetails
          task={details}
          notice={taskLocked(details) ? ARCHIVED_TASK_NOTICE : undefined}
          starting={startState === 'pending'}
          startError={startState && startState !== 'pending' ? startState.message : undefined}
          onClose={() => {
            setStartState()
            close()
          }}
          onStart={
            performs(details)
              ? async () => {
                  if (startState === 'pending' || recovery) return
                  setStartState('pending')
                  const result = await writeTask((signal) => startTask(store, actorId, details, signal))
                  setStartState(result.ok || result.code === 'unreadable' ? undefined : result)
                  if (result.ok) {
                    const task = taskForActor(store.getState().snapshot, actorId, result.taskId)
                    setOverlay(task ? { kind: 'details', task } : undefined)
                  }
                }
              : undefined
          }
          onSubmit={performs(details) ? () => setOverlay({ kind: 'submit', task: details }) : undefined}
        />
      )}
      {overlay?.kind === 'submit' && (
        <TaskSubmissionForm
          task={overlay.task}
          // 提交到一半被改派給別人：任務還在清單上（變成別人的任務），但對提交表單來說已經不能用了
          reassigned={Boolean(visibleTask && visibleTask.assigneeId !== actorId)}
          currentTask={visibleTask && assignedTask(visibleTask, actorId) ? visibleTask : undefined}
          onRefresh={(task) => setOverlay({ kind: 'submit', task })}
          onCancel={() => (currentTask ? setOverlay({ kind: 'details', task: currentTask }) : close())}
          onSubmit={(description, attachment) =>
            writeTask((signal) => submitTask(store, actorId, overlay.task, description, attachment, signal))
          }
          onSuccess={() => setOverlay({ kind: 'success', title: overlay.task.status === 'returned' ? '已重新送審' : '成果已送審' })}
        />
      )}
      {overlay?.kind === 'success' && (
        <TaskDialog
          title={overlay.title}
          onClose={close}
          footer={
            <TaskButton tone="primary" onClick={close}>
              確定
            </TaskButton>
          }
        >
          <p className="text-sm text-ink-2">任務清單已更新。</p>
        </TaskDialog>
      )}
    </div>
  )
}
