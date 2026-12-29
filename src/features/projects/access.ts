import type { User } from '../../types.ts'
import type { Project, ProjectPhase } from './types.ts'

export function isArchived(project: Project): boolean {
  return project.archivedAt !== null
}

export function isMember(user: User, project: Project): boolean {
  return project.members.some((member) => member.userId === user.id)
}

export function projectOwnerId(project: Project): number | undefined {
  return project.members.find((member) => member.role === 'owner')?.userId
}

/** 管理員看得到所有未封存的專案；其他人只看得到自己是成員的。封存的專案誰都看不到（只在歷史專案） */
export function canSeeProject(user: User, project: Project): boolean {
  if (isArchived(project)) return false
  return user.role === 'admin' || isMember(user, project)
}

/** 已封存的專案只有管理員（能用歷史專案的人）可以打開來看，而且只能查看 */
export function canViewArchivedProject(user: User, project: Project): boolean {
  return isArchived(project) && canSeeHistory(user)
}

/** 能不能打開專案頁：看得到的未封存專案，或管理員查看已封存的專案 */
export function canOpenProject(user: User, project: Project): boolean {
  return canSeeProject(user, project) || canViewArchivedProject(user, project)
}

/** 管理員，或擁有者本人。後端有回傳判斷結果（canManage）時以後端為準 */
export function canManageProject(user: User, project: Project): boolean {
  return project.canManage ?? (user.role === 'admin' || projectOwnerId(project) === user.id)
}

export function canCreateProject(user: User): boolean {
  return user.role === 'admin' || user.role === 'manager'
}

/** 歷史專案（復原、永久刪除）只有管理員能用 */
export function canSeeHistory(user: User): boolean {
  return user.role === 'admin'
}

/** 今天的本地日期，YYYY-MM-DD */
export function localToday(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/** 結束日早於今天就是已結束；結束日當天仍算進行中 */
export function projectPhase(project: Pick<Project, 'endDate'>, today: string = localToday()): ProjectPhase {
  return project.endDate < today ? 'ended' : 'active'
}

/**
 * 能不能在專案頁的任務分頁看到任務清單（這個專案的全部任務）：
 * 管理員、專案所屬部門的人、專案成員。不是成員的其他部門同事看到說明文字。
 */
export function canSeeProjectTasks(user: User, project: Pick<Project, 'department' | 'members'>): boolean {
  if (user.role === 'admin' || user.department === project.department) return true
  return project.members.some((member) => member.userId === user.id)
}
