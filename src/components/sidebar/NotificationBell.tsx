import { Bell } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { featureModules, moduleNotificationTypes, type FeatureNotification } from '../../app/featureModules'
import { useCurrentUser } from '../../auth/currentUserContext'
import { isApiEnabled } from '../../lib/api/client'
import { mockNotifications } from '../../mocks/notifications'
import { toBellNotification } from './backendNotifications'
import { useBackendNotifications } from './useBackendNotifications'

const notificationSources = featureModules.flatMap(({ name, useNotifications }) => (useNotifications ? [{ name, useNotifications }] : []))

function NotificationReporter({
  name,
  useNotifications,
  report,
}: {
  name: string
  useNotifications: () => readonly FeatureNotification[]
  report: (name: string, items: readonly FeatureNotification[]) => void
}) {
  const items = useNotifications()
  useEffect(() => {
    report(name, items)
  }, [items, name, report])
  return null
}

function sameNotifications(previous: readonly FeatureNotification[] | undefined, next: readonly FeatureNotification[]) {
  return (
    previous?.length === next.length &&
    previous.every((item, index) => {
      const other = next[index]
      return (
        item.id === other.id &&
        item.title === other.title &&
        item.time === other.time &&
        item.detail === other.detail &&
        item.message === other.message
      )
    })
  )
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleString('zh-TW', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

/** 鈴鐺顯示的通知筆數上限（依 #37 決議） */
const MAX_VISIBLE_NOTIFICATIONS = 30

/** 後端通知在鈴鐺裡的 id 前綴，與 mock:、module: 不衝突 */
const API_PREFIX = 'api:'

/**
 * 鈴鐺與通知清單：只顯示最近 30 筆，紅點與標記已讀也只看這 30 筆。
 * 示範模式：mock 通知＋各模組 useNotifications，已讀狀態只存在記憶體，重新整理會回到 mock 初始值。
 * 後端模式：GET /api/notifications 的通知（文字依模組註冊的 notificationTypes）＋各模組 useNotifications，不顯示 mock；
 * 後端通知的已讀依後端 is_read，打開鈴鐺時有未讀就送 PUT read-all。模組通知的已讀仍只存在記憶體。
 */
export function NotificationBell() {
  const { currentUser } = useCurrentUser()
  return <UserNotificationBell key={currentUser.id} />
}

function UserNotificationBell() {
  // 是否為後端模式在整個執行期間固定
  const apiEnabled = isApiEnabled()
  const backend = useBackendNotifications(apiEnabled)
  const [moduleItems, setModuleItems] = useState<Record<string, readonly FeatureNotification[]>>({})
  const [readIds, setReadIds] = useState(() => new Set(mockNotifications.filter(({ read }) => read).map(({ id }) => `mock:${id}`)))
  const [open, setOpen] = useState(false)
  const wrapperRef = useRef<HTMLDivElement>(null)

  const report = useCallback((name: string, items: readonly FeatureNotification[]) => {
    setModuleItems((previous) => (sameNotifications(previous[name], items) ? previous : { ...previous, [name]: items }))
  }, [])
  const backendItems = useMemo(
    () =>
      apiEnabled
        ? (backend.notices ?? []).map((notice) => ({
            ...toBellNotification(notice, moduleNotificationTypes),
            id: `${API_PREFIX}${notice.id}`,
          }))
        : [],
    [apiEnabled, backend.notices],
  )
  /** 後端通知中已讀的鈴鐺 id */
  const backendReadIds = useMemo(
    () => new Set((backend.notices ?? []).filter(({ isRead }) => isRead).map(({ id }) => `${API_PREFIX}${id}`)),
    [backend.notices],
  )
  const notifications: FeatureNotification[] = [
    ...(apiEnabled ? backendItems : mockNotifications.map(({ id, title, time }) => ({ id: `mock:${id}`, title, time }))),
    ...Object.entries(moduleItems).flatMap(([name, items]) => items.map((item) => ({ ...item, id: `module:${name}:${item.id}` }))),
  ]
  const sorted = notifications.sort((a, b) => Date.parse(b.time) - Date.parse(a.time)).slice(0, MAX_VISIBLE_NOTIFICATIONS)
  const isBackend = (id: string) => id.startsWith(API_PREFIX)
  const isUnread = (id: string) => (isBackend(id) ? !backendReadIds.has(id) : !readIds.has(id))
  const hasUnread = sorted.some(({ id }) => isUnread(id))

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
      setReadIds((previous) => new Set([...previous, ...sorted.flatMap(({ id }) => (isBackend(id) ? [] : [id]))]))
      if (apiEnabled) {
        backend.markShownRead(sorted.flatMap(({ id }) => (isBackend(id) && isUnread(id) ? [id.slice(API_PREFIX.length)] : [])))
      }
    }
    setOpen(!open)
  }

  return (
    <div ref={wrapperRef} className="relative">
      {notificationSources.map(({ name, useNotifications }) => (
        <NotificationReporter key={name} name={name} useNotifications={useNotifications} report={report} />
      ))}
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
          {apiEnabled && backend.failed && <p className="px-4 pb-2 text-[13px] text-ink-2">目前讀不到通知，稍後會自動重試</p>}
          <ul className="max-h-[min(50vh,360px)] overflow-y-auto">
            {sorted.map((n) => (
              <li key={n.id} className="px-4 py-2 hover:bg-black/5">
                <p className="text-[15px] text-ink">{n.title}</p>
                {n.detail && <p className="text-[13px] text-ink-2">{n.detail}</p>}
                {n.message && <p className="my-1 text-[13px] wrap-anywhere whitespace-pre-wrap text-ink">{n.message}</p>}
                <p className="text-[13px] text-ink-2">{formatTime(n.time)}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
