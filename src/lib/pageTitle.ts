import { navItems } from '../config/navItems'

/** 頂部列頁籤要顯示的頁面名稱 */
export function getPageTitle(pathname: string): string {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  const item = navItems.find((navItem) => navItem.path === path)
  if (item) return item.label
  if (path === '/account') return '帳號資訊'
  return '找不到頁面'
}
