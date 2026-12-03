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
