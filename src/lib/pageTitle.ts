import { navItems } from '../config/navItems'
import type { ApprovalRequest } from '../features/approvals/domain/types'
import { approvalSubpageTitles, requestIdFromPath } from '../features/approvals/routes'
import type { NavItem } from '../types'
import { getActiveNavPath, normalizePath } from './navigation'

/** 各功能註冊的子頁面標題（以路徑前綴比對，取最長者） */
const subpageTitles = [...approvalSubpageTitles]

const NOT_FOUND = '找不到頁面'

function matchesPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`)
}

export type TabAccent = 'yellow' | 'teal'

export interface PageTabs {
  /** 路徑屬於某個選單項目（模組）時為該模組；模組頁籤固定在最左邊 */
  module?: Pick<NavItem, 'label' | 'path'>
  title: string
  accent: TabAccent
}

function accentOf(item: NavItem | undefined): TabAccent {
  return item?.group === '個人作業' ? 'yellow' : 'teal'
}

/** 路徑的頁籤標題、所屬模組與色條顏色（申請編號標題見 getTabTitle） */
export function getTabs(pathname: string): PageTabs {
  const path = normalizePath(pathname)
  const activePath = getActiveNavPath(navItems, path)
  const item = navItems.find((navItem) => navItem.path === activePath)

  if (item && item.path === path) return { module: { label: item.label, path: item.path }, title: item.label, accent: accentOf(item) }

  if (item) {
    const subpage = subpageTitles
      .filter(({ prefix }) => matchesPrefix(path, prefix))
      .sort((a, b) => b.prefix.length - a.prefix.length)[0]
    const module = { label: item.label, path: item.path }
    return { module, title: subpage ? subpage.title : NOT_FOUND, accent: accentOf(item) }
  }

  if (path === '/account') return { title: '帳號資訊', accent: 'teal' }
  return { title: NOT_FOUND, accent: 'teal' }
}

/** 頂部列頁籤要顯示的頁面名稱（目前選取的頁籤） */
export function getPageTitle(pathname: string): string {
  return getTabs(pathname).title
}

/**
 * 頂部列頁籤顯示的標題：申請詳情、修改、簽核詳情以申請編號為標題（草稿顯示「草稿」，
 * 找不到申請顯示「找不到此申請」）；其他路徑同 getTabs。
 */
export function getTabTitle(pathname: string, findRequest: (id: string) => ApprovalRequest | undefined): string {
  const path = normalizePath(pathname)
  const id = requestIdFromPath(path)
  if (id === null) return getTabs(path).title
  const request = findRequest(id)
  if (!request) return '找不到此申請'
  return request.number ?? '草稿'
}
