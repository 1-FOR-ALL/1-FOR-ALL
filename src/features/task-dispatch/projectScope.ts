import { isProjectParticipant } from '../projects/api.ts'
import { peerView, taskWorkspace, type TaskWorkspace } from './access.ts'
import { canManageTask, findTaskUser, taskLocked } from './directory.ts'
import { pendingTaskSubmission, type Task, type TaskDraft, type TaskSnapshot } from './model.ts'

/**
 * 任務派發放進專案頁的任務分頁時用的範圍：
 * 只留下某個專案的任務，新增任務時類型和所屬專案固定為該專案。
 */

/**
 * 專案頁任務分頁的任務。沒有 projectId 時就是 taskWorkspace（/tasks 的行為不變）。
 * 有 projectId 時，tasks 是這個專案的全部任務：能打開專案頁的人（成員、管理員）都看得到全部，
 * 每一筆能做什麼另外判斷——能管理的人（canManageTask）可以編輯，負責人本人可以開始、提交，其他人只能檢視。
 * mine 是其中指派給自己的。
 * 任務所屬部門的主管、能管理這筆任務的人（canManageTask）和管理員看得到完整內容；其他成員看自己的任務和 /tasks 一樣（不含前一位負責人的成果），
 * 看別人的任務只有任務本身和狀態（peerView）。
 */
export function projectWorkspace(snapshot: TaskSnapshot, actorId: number, projectId?: string): TaskWorkspace {
  const workspace = taskWorkspace(snapshot, actorId)
  if (!projectId) return workspace
  const inProject = (task: Task) => task.projectId === projectId
  const all = snapshot.tasks.filter(inProject)
  if (snapshot.actor) return { ...workspace, tasks: all, mine: workspace.mine.filter(inProject) }
  const mine = workspace.mine.filter(inProject)
  if (workspace.role === 'admin') return { ...workspace, tasks: all, mine } as TaskWorkspace
  const tasks = all.map((task) => {
    if (workspace.role === 'manager' && workspace.department === task.department) return task
    // 能管理這筆任務的人（例如專案換部門後的擁有者）要看得到成果才能審核
    if (canManageTask(actorId, task)) return task
    return mine.find((own) => own.id === task.id) ?? peerView(task)
  })
  return { ...workspace, tasks, mine } as TaskWorkspace
}

/** 表單的初始草稿；新增任務且有固定專案時，類型是專案任務、所屬專案是該專案 */
export function taskDraftFor(task?: Task, lockedProjectId?: string): TaskDraft {
  const locked = !task && Boolean(lockedProjectId)
  return {
    title: task?.title ?? '',
    description: task?.description ?? '',
    assigneeId: task?.assigneeId ?? null,
    deadline: task?.deadline ?? '',
    kind: locked ? 'project' : (task?.kind ?? 'general'),
    projectId: locked ? lockedProjectId! : (task?.projectId ?? ''),
  }
}

/** 部門主管在這個畫面有沒有「新增任務」：/tasks 的「任務管理」；放在專案頁時，專案要屬於他的部門 */
export function createsTasks(workspace: TaskWorkspace, view: { projectId?: string; myTasks: boolean }): boolean {
  if (workspace.role !== 'manager' || view.myTasks) return false
  return !view.projectId || workspace.projects.some((project) => project.id === view.projectId)
}

/**
 * 這個人在這個畫面能不能管理（編輯、審核、刪除）這筆任務；不含封存鎖定（taskLocked）和資料唯讀。
 * 專案頁：只看 canManageTask，和專案現在屬於哪個部門無關——專案換部門後，擁有者仍能管理既有任務（原部門主管要是專案成員、進得了專案頁才行）。
 * /tasks：主管在「任務管理」才能管理；「我的任務」和管理員的「所有任務」不能。
 */
export function managesTask(
  workspace: TaskWorkspace,
  actorId: number,
  task: Task,
  view: { projectId?: string; myTasks: boolean },
): boolean {
  if (workspace.role === 'employee') return false
  const here = view.projectId ? true : workspace.role === 'manager' && !view.myTasks
  return here && canManageTask(actorId, task)
}

export function pendingTaskReviews(tasks: readonly Task[], actorId: number) {
  if (!tasks.length) return []
  if (tasks[0].remote) return tasks.filter((task) => task.remote?.canManage && !taskLocked(task) && pendingTaskSubmission(task))
  const actor = findTaskUser(actorId)
  if (actor?.role !== 'manager') return []
  return tasks.filter(
    (task) =>
      pendingTaskSubmission(task) &&
      !taskLocked(task) &&
      canManageTask(actorId, task) &&
      (task.department === actor.department || (task.projectId !== null && isProjectParticipant(actor, task.projectId))),
  )
}
