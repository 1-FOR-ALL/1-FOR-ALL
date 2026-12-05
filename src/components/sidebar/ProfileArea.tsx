import { Settings } from 'lucide-react'
import { Link } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { departmentLabels, roleLabels, type User } from '../../types'
import { NotificationBell } from './NotificationBell'

function subtitleOf(user: User) {
  if (user.role === 'admin' || !user.department) return roleLabels[user.role]
  return `${departmentLabels[user.department]}・${roleLabels[user.role]}`
}

export function ProfileArea() {
  const { currentUser } = useCurrentUser()

  const avatar = (
    <div
      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-yellow-200 text-[15px] font-bold text-ink"
      aria-hidden="true"
    >
      {currentUser.name.charAt(0)}
    </div>
  )

  const settings = (
    <Link
      to="/account"
      aria-label="帳號資訊"
      className="flex size-4 items-center justify-center rounded text-ink hover:text-ink-2"
    >
      <Settings size={16} aria-hidden="true" />
    </Link>
  )

  return (
    <div className="border-t border-line">
      <div className="flex h-14 items-center gap-3 pr-4 pl-6">
        {avatar}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold text-ink">{currentUser.name}</p>
          <p className="truncate text-[13px] text-ink-2">{subtitleOf(currentUser)}</p>
        </div>
        <div className="flex items-center gap-2">
          <NotificationBell />
          {settings}
        </div>
      </div>
    </div>
  )
}
