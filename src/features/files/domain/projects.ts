import type { User } from '../../../types'
import {
  isProjectArchived,
  isProjectParticipant,
  seedProjectMemberIds,
  useProjects,
  useVisibleProjects,
  visibleProjects,
} from '../../projects/api'
import type { FileArea, Project } from './types'

/**
 * 檔案管理的專案清單：來源是專案管理（projects/api），只含使用者看得到的未封存專案。
 * 檔案管理只有這個檔案依賴專案管理；頁面一律從這裡拿專案，不自己保留清單。
 */

/** React hook：專案管理有變動（新增、改名、封存、復原，包含其他分頁）時重新渲染 */
export function useFileProjects(user: User): readonly Project[] {
  return useVisibleProjects(user)
}

/** 不需要 React 的版本 */
export function fileProjects(user: User): readonly Project[] {
  return visibleProjects(user)
}

/**
 * 檔案區所屬的專案是否已封存：封存後檔案只能檢視，不能寫入（和專案頁的檔案分頁一致）。
 * 個人、部門檔案區，以及專案不存在（已永久刪除）時回傳 false。
 */
export function areaArchived(area: FileArea): boolean {
  return area.type === 'project' && isProjectArchived(area.projectId)
}

/**
 * 使用者能不能使用這個檔案區所屬的專案：專案檔案區只對專案成員和管理員開放，
 * 被移出專案後，自己上傳過的檔案也不能再開啟或異動。不看專案是否封存（封存由 areaArchived 另外判斷）。
 * 個人、部門檔案區一律回傳 true（由各自的規則判斷）。
 */
export function canUseProjectArea(user: User, area: FileArea): boolean {
  return area.type !== 'project' || isProjectParticipant(user, area.projectId)
}

/**
 * 使用者是不是專案的成員（含擁有者），已封存的專案也查得到；管理員不是成員時為 false。
 * isProjectParticipant 把管理員一律當成可以使用，這裡以一般員工的身分查，只看成員名單
 */
export function isProjectMember(user: User, projectId: string): boolean {
  return isProjectParticipant({ ...user, role: 'employee' }, projectId)
}

/** 示範專案一開始的成員（擁有者排第一）：示範檔案的上傳者從這裡輪流分配，才會都是該專案的成員 */
export function demoProjectMemberIds(projectId: string): readonly number[] {
  return seedProjectMemberIds(projectId)
}

/** React hook：專案被封存或復原（包含其他分頁）時重新渲染 */
export function useAreaArchived(area: FileArea): boolean {
  useProjects()
  return areaArchived(area)
}
