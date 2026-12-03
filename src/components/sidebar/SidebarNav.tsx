import { NavLink } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { navItems } from '../../config/navItems'
import { getVisibleNavGroups } from '../../lib/navigation'
import { mockPendingCounts } from '../../mocks/pendingCounts'
import { dotClasses } from './dotClasses'

export function SidebarNav() {
  const { currentUser } = useCurrentUser()
  const groups = getVisibleNavGroups(navItems, currentUser.role)

  return (
    <nav aria-label="主選單" className="flex flex-1 flex-col gap-3 overflow-y-auto px-3 pt-6">
      {groups.map(({ group, items }) => (
        <div key={group} className="flex flex-col gap-1">
          <h2 className="flex h-6 items-center px-3 text-[12px] font-bold text-ink-2">{group}</h2>
          {items.map((item) => {
            const hasPending = (mockPendingCounts[item.path] ?? 0) > 0
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={!item.matchNested}
                className={({ isActive }) =>
                  `flex h-9 items-center gap-2 rounded-lg px-3 text-[15px] text-ink ${
                    isActive ? 'bg-teal-200 font-bold' : 'hover:bg-black/5'
                  }`
                }
              >
                <span className={`size-2 shrink-0 rounded-full ${dotClasses[item.dot]}`} aria-hidden="true" />
                <span>{item.label}</span>
                {hasPending && (
                  <span
                    className="ml-auto size-2 rounded-full bg-warning"
                    aria-label="有待處理事項"
                  />
                )}
              </NavLink>
            )
          })}
        </div>
      ))}
    </nav>
  )
}
