import type { NavGroup, NavItem, Role } from '../types'

export interface VisibleNavGroup {
  group: NavGroup
  items: NavItem[]
}

/**
 * 依角色過濾選單：保留原本順序，只回傳該角色看得到的項目，
 * 沒有任何可見項目的群組（連同標題）不回傳。
 */
export function getVisibleNavGroups(items: NavItem[], role: Role): VisibleNavGroup[] {
  const groups: VisibleNavGroup[] = []
  for (const item of items) {
    if (!item.roles.includes(role)) continue
    const last = groups[groups.length - 1]
    if (last && last.group === item.group) {
      last.items.push(item)
    } else {
      groups.push({ group: item.group, items: [item] })
    }
  }
  return groups
}

/**
 * 側欄所在頁：在「路徑等於網址」或「網址以 路徑 + '/' 開頭」的項目中取路徑最長者；
 * 首頁 '/' 只在完全相符時成立，沒有相符時回傳 null。不需要逐項設定。
 */
export function getActiveNavPath(items: NavItem[], pathname: string): string | null {
  let active: string | null = null
  for (const { path } of items) {
    const matches = path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`)
    if (matches && (active === null || path.length > active.length)) active = path
  }
  return active
}

/** 頂部列選中頁籤頂端色條的色系。 */
export type TabAccent = 'teal' | 'yellow'

/** 群組 → 頁籤色條色系；沒列出的群組（工作台、公司共用）用 teal。 */
const GROUP_ACCENT: Partial<Record<NavGroup, TabAccent>> = {
  個人作業: 'yellow',
}

/**
 * 頂部列頁籤色條：依目前網址所屬的側欄群組決定（與側欄所在頁相同的最長路徑比對）。
 * 請傳入完整的 navItems（不依角色過濾），顏色只跟網址有關；
 * 沒有相符項目（/account、找不到頁面）時回傳 'teal'。模組不需要自己設定。
 */
export function getTabAccent(items: NavItem[], pathname: string): TabAccent {
  const activePath = getActiveNavPath(items, pathname)
  const group = items.find((item) => item.path === activePath)?.group
  return (group && GROUP_ACCENT[group]) ?? 'teal'
}
