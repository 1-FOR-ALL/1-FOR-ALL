import { FILES_PATH } from '../routes'

export interface FilesTab {
  id: string
  label: string
  path: string
  selected: boolean
  closable: boolean
}

/** 子頁面路徑 → 頁籤標題 */
const subpages: { match: RegExp; id: string; label: string }[] = [
  { match: /^\/files\/upload\/?$/, id: 'upload', label: '上傳檔案' },
  { match: /^\/files\/new-document\/?$/, id: 'new-document', label: '新增文件' },
  { match: /^\/files\/documents\/[^/]+\/edit\/?$/, id: 'edit-document', label: '編輯文件' },
  { match: /^\/files\/dispatch\/?$/, id: 'dispatch', label: '派發檔案' },
]

/**
 * 頂部列頁籤（頂部列頁籤依路由產生）：固定的「檔案管理」，
 * 在子頁面時再加一個可關閉的子頁頁籤；關閉後回到 /files。
 */
export function buildFilesTabs(pathname: string, homeSearch = ''): FilesTab[] {
  const subpage = subpages.find((page) => page.match.test(pathname))
  const tabs: FilesTab[] = [{ id: 'home', label: '檔案管理', path: FILES_PATH + homeSearch, selected: !subpage, closable: false }]
  if (subpage) tabs.push({ id: subpage.id, label: subpage.label, path: pathname, selected: true, closable: true })
  return tabs
}
