import type { User } from '../../../types'
import { isProjectArchived, useProjects, useVisibleProjects, visibleProjects } from '../../projects/api'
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

/** React hook：專案被封存或復原（包含其他分頁）時重新渲染 */
export function useAreaArchived(area: FileArea): boolean {
  useProjects()
  return areaArchived(area)
}
