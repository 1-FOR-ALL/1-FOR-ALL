import type { Project } from '../domain/types'
import { FILES_PATH } from '../routes'
import type { FilesTabsState } from './openTabs'

export interface FilesTab {
  id: string
  label: string
  path: string
  selected: boolean
  closable: boolean
}

/** 子頁路徑 → 頁籤標題；專案等待頁用專案名稱 */
export function tabTitle(path: string, projects: readonly Project[]): string {
  const pathname = path.split('?')[0]
  if (/^\/files\/upload\/?$/.test(pathname)) return '上傳檔案'
  if (/^\/files\/new-document\/?$/.test(pathname)) return '新增文件'
  if (/^\/files\/documents\/[^/]+\/edit\/?$/.test(pathname)) return '編輯文件'
  if (/^\/files\/dispatch\/?$/.test(pathname)) return '派發檔案'
  const project = pathname.match(/^\/files\/projects\/([^/]+)\/?$/)
  if (project) return projects.find((candidate) => candidate.id === decodeURIComponent(project[1]))?.name ?? '專案'
  return '檔案管理'
}

/**
 * 頂部列頁籤（子頁頁籤沿用簽核的保留機制）：最左邊是不可關閉的「檔案管理」（回到首頁上次的位置），
 * 後面依開啟順序列出可關閉的子頁頁籤；activeKey 為 null 時選中「檔案管理」。
 */
export function buildFilesTabs(state: FilesTabsState, activeKey: string | null, projects: readonly Project[]): FilesTab[] {
  return [
    { id: FILES_PATH, label: '檔案管理', path: state.home, selected: activeKey === null, closable: false },
    ...state.tabs.map((tab) => ({
      id: tab.key,
      label: tabTitle(tab.path, projects),
      path: tab.path,
      selected: tab.key === activeKey,
      closable: true,
    })),
  ]
}
