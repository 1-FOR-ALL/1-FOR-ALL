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

/** 去掉結尾斜線（根路徑 / 保留）；側欄高亮與頂部頁籤共用 */
export function normalizePath(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
}

/**
 * 目前路徑對應的選單項目路徑：路徑相同或為其子路徑（例如 /approvals/new 對應 /approvals）。
 * 首頁 `/` 只在完全相同時符合；多個項目符合時取路徑最長者（/announcements/manage 對應公告管理）。
 */
export function getActiveNavPath(items: NavItem[], pathname: string): string | null {
  const path = normalizePath(pathname)
  let active: string | null = null
  for (const item of items) {
    const matches = item.path === '/' ? path === '/' : path === item.path || path.startsWith(`${item.path}/`)
    if (matches && (active === null || item.path.length > active.length)) active = item.path
  }
  return active
}
