import { useLocation } from 'react-router'
import { getPageTitle } from '../lib/pageTitle'

/** 內容區上方的頂部列，顯示目前頁面名稱的資料夾頁籤 */
export function TopBar() {
  const { pathname } = useLocation()

  return (
    <header className="flex h-16 shrink-0 items-end border-b border-line bg-white">
      <div className="-mb-px flex h-[42px] items-center border-x border-t-2 border-x-line border-t-teal-400 bg-white px-4 text-[16px] font-bold text-ink">
        {getPageTitle(pathname)}
      </div>
    </header>
  )
}
