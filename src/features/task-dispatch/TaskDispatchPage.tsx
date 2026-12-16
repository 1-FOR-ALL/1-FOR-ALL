import { useEffect, useState, useSyncExternalStore } from 'react'
import { Plus } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { ContentTabs } from '../../components/ui/ContentTabs'
import { useProjects } from '../projects/api'
import { assignedTask, taskForActor, type TaskWorkspace } from './access'
import { ARCHIVED_TASK_NOTICE, departmentProjects, taskLocked } from './directory'
import { createTask, deleteTask, reviewTask, startTask, submitTask, updateTask } from './actions'
import { indexedTaskStorage, subscribeToTaskChanges } from './indexedTaskStorage'
import { pendingTaskSubmission, type Task } from './model'
import { createsTasks, managesTask, pendingTaskReviews, projectWorkspace } from './projectScope'
import { taskPaths } from './routes'
import { createTaskStore, type TaskStore } from './storage'
import { TaskStorageRecovery } from './storageRecovery'
import { TaskButton, TaskConfirmation, TaskDialog } from './TaskDialog'
import { CompletedTaskResult, TaskDetails } from './TaskDetails'
import { TaskForm, type TaskFormScope } from './TaskForm'
import { TaskList } from './TaskList'
import { TaskReviewDialog } from './TaskReviewDialog'
import { TaskSubmissionForm } from './TaskSubmissionForm'
import { useTaskWriter } from './write'

type Overlay =
  | { kind: 'create' }
  | { kind: 'edit' | 'delete' | 'details' | 'submit' | 'review' | 'result'; task: Task }
  | { kind: 'success'; title: string }

/**
 * projectId：放進專案頁的任務分頁時傳入，只列出該專案的任務，不顯示頁面自己的標題和外層留白，
 * 新增任務時類型和所屬專案固定為該專案。不傳時就是 /tasks 原本的頁面。
 */
export function TaskDispatchPage({ projectId, projectLabel }: { projectId?: string; projectLabel?: string } = {}) {
  const { currentUser } = useCurrentUser()
  // 訂閱專案變動：在專案管理（包含其他分頁）新增、改名、封存後，專案下拉和「所屬專案」欄不用重新整理就更新
  useProjects()
  const [store] = useState(() => createTaskStore(indexedTaskStorage))
  const { snapshot, error, readOnly } = useSyncExternalStore(store.subscribe, store.getState)
  useEffect(() => {
    const unsubscribe = subscribeToTaskChanges(store.reload)
    void store.reload()
    return unsubscribe
  }, [store])
  if (readOnly && !error) {
    return (
      <p className={projectId ? 'text-sm text-ink-2' : 'px-4 pt-8 text-sm text-ink-2 sm:px-8'} role="status">
        正在讀取任務資料。
      </p>
    )
  }
  return (
    <section className={projectId ? 'text-ink' : 'max-w-[1208px] px-4 pt-8 pb-10 text-ink sm:px-8'} aria-label="任務派發">
      {error && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded border border-warning/30 bg-warning/5 p-3 text-sm">
          <p role="alert">{error}</p>
          {readOnly && <TaskButton onClick={store.reload}>重新讀取</TaskButton>}
        </div>
      )}
      <TaskStorageRecovery.Provider value={readOnly ? { message: error, reload: store.reload } : null}>
        <TaskWorkspaceView
          key={currentUser.id}
          workspace={projectWorkspace(snapshot, currentUser.id, projectId)}
          allTasks={snapshot.tasks}
          store={store}
          actorId={currentUser.id}
          readOnly={readOnly}
          projectId={projectId}
          projectLabel={projectLabel}
        />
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
  projectId,
  projectLabel,
}: {
  workspace: TaskWorkspace
  allTasks: readonly Task[]
  store: TaskStore
  actorId: number
  readOnly: boolean
  projectId?: string
  /** 專案頁傳入的專案名稱：專案已封存時任務派發查不到名稱，清單用這個顯示 */
  projectLabel?: string
}) {
  const [params, setParams] = useSearchParams()
  const manager = workspace.role === 'manager' ? workspace : undefined
  const reviewQueue = Boolean(manager) && !projectId && params.get('review') === 'pending'
  const linkedId = projectId || reviewQueue ? null : params.get('task')
  const [overlayState, setOverlayState] = useState<{ reviewQueue: boolean; routeVersion: number; overlay?: Overlay }>({
    reviewQueue,
    routeVersion: 0,
  })
  if (overlayState.reviewQueue !== reviewQueue) {
    setOverlayState({ reviewQueue, routeVersion: overlayState.routeVersion + 1 })
  }

  function setOverlay(overlay: Overlay | undefined) {
    // 已離開的視窗即使稍後完成儲存，也不能在新畫面開啟成功通知。
    setOverlayState((current) => (current.routeVersion === overlayState.routeVersion ? { ...current, overlay } : current))
  }

  const writeTask = useTaskWriter()
  function close() {
    setOverlay(undefined)
    if (linkedId) {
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
  const [view, setView] = useState<'manage' | 'mine'>(() =>
    linkedId &&
    workspace.mine.some((task) => task.id === linkedId) &&
    (params.get('view') === 'mine' || !workspace.tasks.some((task) => task.id === linkedId))
      ? 'mine'
      : 'manage',
  )
  const myTasks = !reviewQueue && Boolean(scopeLabel) && !projectId && view === 'mine'
  const title = reviewQueue ? '待審核成果' : myTasks ? '我的任務' : (scopeLabel ?? '我的任務')
  const tasks = reviewQueue ? (readOnly ? [] : pendingTaskReviews(allTasks, actorId)) : myTasks ? workspace.mine : workspace.tasks
  const linkedTask = linkedId ? tasks.find((task) => task.id === linkedId) : undefined
  const overlay: Overlay | undefined = overlayState.overlay ?? (linkedTask ? { kind: 'details', task: linkedTask } : undefined)
  // 部門主管才有新增任務；放在專案頁時，專案要屬於他的部門
  const managing = !reviewQueue && !readOnly && createsTasks(workspace, { projectId, myTasks })
  // 每一筆能不能異動另外判斷，和有沒有「新增任務」無關：指派給主管或管理員的任務只有專案擁有者能管理；
  // 專案換部門後，擁有者在專案頁仍能管理既有任務。管理員只在專案頁管理；/tasks 的「所有任務」一律只能檢視
  const manages = (task: Task) => !readOnly && managesTask(workspace, actorId, task, { projectId, myTasks })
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
      : { department: task.department, projects: departmentProjects(task.department) }
  const selected = overlay && 'task' in overlay ? overlay.task : undefined
  const currentTask = readOnly || !selected ? undefined : tasks.find((task) => task.id === selected.id)
  const details = overlay?.kind === 'details' ? (readOnly ? overlay.task : currentTask) : undefined
  const pendingReview = overlay?.kind === 'review' ? pendingTaskSubmission(overlay.task) : undefined
  const completedResult = overlay?.kind === 'result' ? overlay.task.submissions.at(-1) : undefined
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
  const createButton = managing && (
    <TaskButton tone="primary" onClick={() => setOverlay({ kind: 'create' })}>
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
            setView(next)
            close()
          }}
        />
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
        <TaskForm
          workspace={manager}
          lockedProjectId={projectId}
          onClose={close}
          onSave={(draft) => writeTask((signal) => createTask(store, actorId, draft, signal))}
          onSaved={() => setOverlay({ kind: 'success', title: '任務已建立' })}
        />
      )}
      {editor && overlay?.kind === 'edit' && (
        <TaskForm
          workspace={formScope(overlay.task)}
          task={overlay.task}
          currentTask={currentTask}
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
          currentTask={currentTask}
          submission={pendingReview}
          onRefresh={(task) => setOverlay({ kind: 'review', task })}
          onClose={() => setOverlay(!reviewQueue && currentTask ? { kind: 'edit', task: currentTask } : undefined)}
          onReview={(outcome, opinion) =>
            writeTask((signal) => reviewTask(store, actorId, { ...overlay.task, submissionId: pendingReview.id }, outcome, opinion, signal))
          }
          onSuccess={(outcome) => setOverlay({ kind: 'success', title: outcome === 'returned' ? '已退回修改' : '審核已通過' })}
        />
      )}
      {editor && overlay?.kind === 'result' && completedResult && (
        <CompletedTaskResult
          task={overlay.task}
          submission={completedResult}
          onClose={() => setOverlay({ kind: 'edit', task: overlay.task })}
        />
      )}
      {editor && overlay?.kind === 'delete' && (
        <TaskConfirmation
          title="刪除任務？"
          label="刪除"
          tone="danger"
          onCancel={close}
          onConfirm={() => writeTask((signal) => deleteTask(store, actorId, overlay.task, signal))}
          onSuccess={() => setOverlay({ kind: 'success', title: '任務已刪除' })}
        >
          <p className="text-sm">確定刪除「{overlay.task.title}」任務？</p>
          <p className="mt-2 text-sm text-warning">刪除後無法復原。</p>
        </TaskConfirmation>
      )}
      {details && (
        <TaskDetails
          task={details}
          notice={taskLocked(details) ? ARCHIVED_TASK_NOTICE : undefined}
          onClose={close}
          onStart={
            performs(details)
              ? async () => {
                  const result = await writeTask((signal) => startTask(store, actorId, details, signal))
                  if (result.ok) {
                    const task = taskForActor(store.getState().snapshot, actorId, result.taskId)
                    setOverlay(task ? { kind: 'details', task } : undefined)
                  }
                  return result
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
          currentTask={currentTask && assignedTask(currentTask, actorId) ? currentTask : undefined}
          onRefresh={(task) => setOverlay({ kind: 'submit', task })}
          onCancel={() => setOverlay(currentTask ? { kind: 'details', task: currentTask } : undefined)}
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
