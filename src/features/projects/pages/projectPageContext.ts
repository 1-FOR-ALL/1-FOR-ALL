import { useOutletContext } from 'react-router'
import type { Project } from '../types'

/** 專案頁傳給各分頁的資料 */
export interface ProjectPageContext {
  project: Project
  canManage: boolean
  /** 離開專案頁被擋下、使用者選擇留下來時呼叫，取消頂部列頁籤的關閉 */
  keepTab: () => void
}

export function useProjectPage(): ProjectPageContext {
  return useOutletContext<ProjectPageContext>()
}
