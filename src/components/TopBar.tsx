import { X } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { useApprovals } from '../features/approvals/store/hooks'
import { getTabTitle, getTabs, type TabAccent } from '../lib/pageTitle'
import { useOpenTabs } from '../lib/useOpenTabs'

/** Tailwind 需要完整的 class 字串才能產生樣式 */
const accentBorder: Record<TabAccent, string> = {
  yellow: 'border-t-yellow-400',
  teal: 'border-t-teal-400',
}

const activeClass = '-mb-px h-[42px] border-x border-t-2 border-x-line bg-white font-bold text-ink'
const inactiveClass = '-mb-px h-10 border-t border-l border-line bg-paper-soft text-ink-2 hover:text-ink'

/**
 * 內容區上方的頂部列，顯示資料夾頁籤：
 * 最左邊是目前模組的頁籤（不可關閉），後面是這個模組已開的子頁面頁籤（可關閉）。
 * 不屬於任何模組的頁面（帳號資訊、找不到頁面）只顯示一個頁籤。
 */
export function TopBar() {
  const { pathname } = useLocation()
  const requests = useApprovals()
  const { modulePath, tabs, activeKey, close } = useOpenTabs()
  const current = getTabs(pathname)
  const accent = accentBorder[current.accent]
  const findRequest = (id: string) => requests.find((request) => request.id === id)

  if (modulePath === null || !current.module) {
    return (
      <header className="flex h-16 shrink-0 items-end border-b border-line bg-white">
        <div aria-current="page" className={`flex items-center px-4 text-[16px] ${activeClass} ${accent}`}>
          {current.title}
        </div>
      </header>
    )
  }

  const moduleActive = activeKey === null

  return (
    <header className="flex h-16 shrink-0 items-end border-b border-line bg-white">
      <Link
        to={current.module.path}
        aria-current={moduleActive ? 'page' : undefined}
        className={`flex items-center px-4 text-[16px] ${moduleActive ? `${activeClass} ${accent}` : inactiveClass}`}
      >
        {current.module.label}
      </Link>
      {tabs.map((tab) => {
        const active = tab.key === activeKey
        const title = getTabTitle(tab.path, findRequest)
        return (
          <div
            key={tab.key}
            className={`flex items-center gap-2 pr-3 text-[16px] ${active ? `${activeClass} ${accent}` : inactiveClass}`}
          >
            <Link to={tab.path} aria-current={active ? 'page' : undefined} className="flex h-full items-center pl-4">
              {title}
            </Link>
            <button
              type="button"
              onClick={() => close(tab.key)}
              aria-label={`關閉${title}`}
              className="flex size-5 items-center justify-center rounded text-ink-2 hover:bg-black/5 hover:text-ink"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )
      })}
    </header>
  )
}
