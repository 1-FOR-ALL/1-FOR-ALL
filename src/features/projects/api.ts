import { useMemo, useSyncExternalStore } from 'react'
import type { Department, User } from '../../types.ts'
import { canSeeProject, isMember } from './access.ts'
import { getProjectStore } from './projectStore.ts'
import { createSeedProjects } from './seed.ts'
import type { Project } from './types.ts'

/**
 * 給其他模組（任務派發、檔案管理等）讀取專案的唯讀介面。
 * 不需要 Provider，直接 import；全部只包含未封存的專案。
 */

export type { Project, ProjectMember } from './types.ts'

/** React hook：未封存的專案；專案有變動（包含其他分頁的修改）會重新渲染 */
export function useProjects(): readonly Project[] {
  const store = getProjectStore()
  return useSyncExternalStore(store.subscribe, store.getActive, store.getActive)
}

/** 未封存的專案；不需要 React */
export function getProjects(): readonly Project[] {
  return getProjectStore().getActive()
}

/** 專案名稱；id 是 null、不存在或已封存時回傳 null */
export function projectName(id: string | null): string | null {
  return getProjects().find((project) => project.id === id)?.name ?? null
}

/** 專案存在而且已封存；id 是 null、不存在（包含已永久刪除）時回傳 false */
export function isProjectArchived(id: string | null): boolean {
  if (id === null) return false
  const project = getProjectStore()
    .getAll()
    .find((candidate) => candidate.id === id)
  return project !== undefined && project.archivedAt !== null
}

/**
 * 使用者是不是這個專案的人：成員（含擁有者）或管理員。已封存的專案也查得到（封存另外用 isProjectArchived 判斷）。
 * id 不存在（包含已永久刪除）時回傳 false。成員被移出後立刻變成 false。
 */
export function isProjectParticipant(user: User, id: string): boolean {
  const project = getProjectStore()
    .getAll()
    .find((candidate) => candidate.id === id)
  return project !== undefined && (user.role === 'admin' || isMember(user, project))
}

/**
 * 示範專案一開始的成員（擁有者排第一），以 seed.ts 為準，不受之後在專案管理的異動影響；不是示範專案時是空陣列。
 * 給其他模組產生示範資料用（例如檔案管理的示範檔案上傳者）。
 */
export function seedProjectMemberIds(id: string): readonly number[] {
  return (
    createSeedProjects()
      .find((project) => project.id === id)
      ?.members.map((member) => member.userId) ?? []
  )
}

/** 專案擁有者的使用者 id（已封存的專案也查得到）；id 是 null、不存在（包含已永久刪除）時回傳 null */
export function projectOwnerId(id: string | null): number | null {
  if (id === null) return null
  const project = getProjectStore()
    .getAll()
    .find((candidate) => candidate.id === id)
  return project?.members.find((member) => member.role === 'owner')?.userId ?? null
}

/** 專案成員的使用者 id；id 是 null、不存在或已封存時是空陣列 */
export function projectMemberIds(id: string | null): readonly number[] {
  return (
    getProjects()
      .find((project) => project.id === id)
      ?.members.map((member) => member.userId) ?? []
  )
}

/** 某個部門未封存的專案 */
export function departmentProjects(department: Department): readonly Project[] {
  return getProjects().filter((project) => project.department === department)
}

/** 專案頁的網址 */
export function projectPath(id: string): string {
  return `/projects/${encodeURIComponent(id)}`
}

/** 使用者看得到的未封存專案：管理員看全部，其他人只看自己是成員（含擁有者）的；不需要 React */
export function visibleProjects(user: User): readonly Project[] {
  return getProjects().filter((project) => canSeeProject(user, project))
}

/** React hook：使用者看得到的未封存專案；專案有變動（包含其他分頁的修改）會重新渲染 */
export function useVisibleProjects(user: User): readonly Project[] {
  const projects = useProjects()
  return useMemo(() => projects.filter((project) => canSeeProject(user, project)), [projects, user])
}
