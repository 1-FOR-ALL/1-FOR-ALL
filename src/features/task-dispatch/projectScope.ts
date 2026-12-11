import { taskWorkspace, type TaskWorkspace } from './access.ts'
import type { Task, TaskDraft, TaskSnapshot } from './model.ts'

/**
 * 任務派發放進專案頁的任務分頁時用的範圍：
 * 只留下某個專案的任務，新增任務時類型和所屬專案固定為該專案。
 */

/**
 * 使用者在某個專案裡看得到的任務。沒有 projectId 時就是 taskWorkspace（/tasks 的行為不變）。
 * 主管、員工：照任務派發的規則，再只留下這個專案的任務。
 * 管理員：看得到這個專案的全部任務，但只能查看（任務的新增、修改、審核仍由部門主管負責）。
 */
export function projectWorkspace(snapshot: TaskSnapshot, actorId: number, projectId?: string): TaskWorkspace {
  const workspace = taskWorkspace(snapshot, actorId)
  if (!projectId) return workspace
  const source = workspace.role === 'admin' ? snapshot.tasks : workspace.tasks
  return { ...workspace, tasks: source.filter((task) => task.projectId === projectId) } as TaskWorkspace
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
