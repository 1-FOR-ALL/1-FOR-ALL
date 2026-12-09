import { Link, useLocation } from 'react-router'
import { usePendingCounts } from '../../app/featureModules'
import { useCurrentUser } from '../../auth/currentUserContext'
import { navItems } from '../../config/navItems'
import { getActiveNavPath, getGroupAccent, getVisibleNavGroups, type TabAccent } from '../../lib/navigation'
import { dotClasses } from './dotClasses'

/** 選中項目底色依群組色系；Tailwind 需要完整的 class 字串，不能用字串拼接 */
const activeBgClasses: Record<TabAccent, string> = {
  teal: 'bg-teal-200',
  yellow: 'bg-yellow-200',
}

export function SidebarNav() {
  const { currentUser } = useCurrentUser()
  const { pathname } = useLocation()
  // 待處理數量：mock 與各模組 usePendingCount 合併，模組回報優先
  const pendingCounts = usePendingCounts()
  const groups = getVisibleNavGroups(navItems, currentUser.role)
  // 所在頁：最長路徑相符，子頁面（例如 /broadcasts/history）也標示所屬項目
  const activePath = getActiveNavPath(navItems, pathname)

  return (
    <nav aria-label="主選單" className="flex flex-1 flex-col gap-3 overflow-y-auto px-3 pt-6">
      {groups.map(({ group, items }) => (
        <div key={group} className="flex flex-col gap-1">
          <h2 className="flex h-6 items-center px-3 text-[12px] font-bold text-ink-2">{group}</h2>
          {items.map((item) => {
            const hasPending = (pendingCounts[item.path] ?? 0) > 0
            const isActive = item.path === activePath
            return (
              <Link
                key={item.path}
                to={item.path}
                aria-current={isActive ? 'page' : undefined}
                className={`flex h-9 items-center gap-2 rounded-lg px-3 text-[15px] text-ink ${
                  isActive ? `${activeBgClasses[getGroupAccent(item.group)]} font-bold` : 'hover:bg-black/5'
                }`}
              >
                <span className={`size-2 shrink-0 rounded-full ${dotClasses[item.dot]}`} aria-hidden="true" />
                <span>{item.label}</span>
                {hasPending && <span className="ml-auto size-2 rounded-full bg-warning" aria-label="有待處理事項" />}
              </Link>
            )
          })}
        </div>
      ))}
    </nav>
  )
}
