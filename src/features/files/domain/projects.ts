import type { User } from '../../../types'
import { useVisibleProjects, visibleProjects } from '../../projects/api'
import type { Project } from './types'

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
