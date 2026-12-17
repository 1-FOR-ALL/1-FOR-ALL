import { navItems, standalonePages } from '../config/navItems'

/** 頂部列頁籤要顯示的頁面名稱：側欄選單項目或不在側欄的頁面（例如帳號資訊），以完整路徑比對 */
export function getPageTitle(pathname: string): string {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  const page = [...navItems, ...standalonePages].find((item) => item.path === path)
  return page ? page.label : '找不到頁面'
}
