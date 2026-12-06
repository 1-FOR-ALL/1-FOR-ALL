import { Bell } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { mockNotifications } from '../../mocks/notifications'

function formatTime(iso: string) {
  return new Date(iso).toLocaleString('zh-TW', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

/** 鈴鐺與通知清單：已讀狀態只存在記憶體，重新整理會回到 mock 初始值 */
export function NotificationBell() {
  const [notifications, setNotifications] = useState(mockNotifications)
  const [open, setOpen] = useState(false)
  const wrapperRef = useRef<HTMLDivElement>(null)

  const hasUnread = notifications.some((n) => !n.read)
  const sorted = [...notifications].sort((a, b) => Date.parse(b.time) - Date.parse(a.time))

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const toggle = () => {
    if (!open) {
      setNotifications((list) => list.map((n) => ({ ...n, read: true })))
    }
    setOpen(!open)
  }

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={hasUnread ? '通知（有未讀）' : '通知'}
        aria-expanded={open}
        className="relative flex size-4 items-center justify-center rounded text-ink hover:text-ink-2"
      >
        <Bell size={16} aria-hidden="true" />
        {hasUnread && <span className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-warning" />}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="通知清單"
          className="absolute bottom-0 left-full z-40 ml-3 w-72 rounded-lg border border-line bg-white py-2 shadow-lg"
        >
          <p className="px-4 pb-2 text-[13px] font-bold text-ink-2">通知</p>
          <ul>
            {sorted.map((n) => (
              <li key={n.id} className="px-4 py-2 hover:bg-black/5">
                <p className="text-[15px] text-ink">{n.title}</p>
                <p className="text-[13px] text-ink-2">{formatTime(n.time)}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
