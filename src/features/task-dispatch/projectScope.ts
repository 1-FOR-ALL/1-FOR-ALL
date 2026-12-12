import { peerView, taskWorkspace, type TaskWorkspace } from './access.ts'
import type { Task, TaskDraft, TaskSnapshot } from './model.ts'

/**
 * 任務派發放進專案頁的任務分頁時用的範圍：
 * 只留下某個專案的任務，新增任務時類型和所屬專案固定為該專案。
 */

/**
 * 專案頁任務分頁的任務。沒有 projectId 時就是 taskWorkspace（/tasks 的行為不變）。
 * 有 projectId 時，tasks 是這個專案的全部任務：能打開專案頁的人（成員、管理員）都看得到全部，
 * 每一筆能做什麼另外判斷——能管理的人（canManageTask）可以編輯，負責人本人可以開始、提交，其他人只能檢視。
 * mine 是其中指派給自己的。
 * 專案所屬部門的主管和管理員看得到完整內容；其他成員看自己的任務和 /tasks 一樣（不含前一位負責人的成果），
 * 看別人的任務只有任務本身和狀態（peerView）。
 */
export function projectWorkspace(snapshot: TaskSnapshot, actorId: number, projectId?: string): TaskWorkspace {
  const workspace = taskWorkspace(snapshot, actorId)
  if (!projectId) return workspace
  const inProject = (task: Task) => task.projectId === projectId
  const all = snapshot.tasks.filter(inProject)
  const mine = workspace.mine.filter(inProject)
  if (workspace.role === 'admin') return { ...workspace, tasks: all, mine } as TaskWorkspace
  const tasks = all.map((task) => {
    if (workspace.role === 'manager' && workspace.department === task.department) return task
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
