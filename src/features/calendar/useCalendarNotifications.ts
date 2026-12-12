import { useMemo } from 'react'
import type { FeatureNotification } from '../../app/featureModules'
import { useCurrentUser } from '../../auth/currentUserContext'
import type { User } from '../../types'
import { EVENT_SCOPE_LABELS } from './calendar'
import { useCalendarEvents } from './calendarEventsContext'
import { noticeMarksEvent, type CalendarState } from './calendarState'

const NOTICE_LABELS = {
  created: '新增行程',
  updated: '行程已更新',
  added: '受邀參加行程',
  removed: '已移出行程',
  cancelled: '行程已取消',
}

export function getCalendarNotifications(
  events: CalendarState['events'],
  notices: CalendarState['notices'],
  user: User,
): FeatureNotification[] {
  return notices.flatMap((notice) => {
    if (notice.userId !== user.id || notice.kind === 'demo') return []
    const label = NOTICE_LABELS[notice.kind]
    if (!noticeMarksEvent(notice.kind)) return [{ id: notice.id, title: `${label}：${notice.title}`, time: notice.time }]

    const event = events.find(({ id }) => id === notice.eventId)
    if (!event) return []
    const dates = event.endDate && event.endDate !== event.date ? `${event.date}～${event.endDate}` : event.date
    return [
      {
        id: notice.id,
        title: `${label}：${event.title}`,
        detail: `${EVENT_SCOPE_LABELS[event.scope]}｜${dates} ${event.allDay ? '全天' : event.time}`,
        time: notice.time,
      },
    ]
  })
}

export function useCalendarNotifications(): readonly FeatureNotification[] {
  const { currentUser } = useCurrentUser()
  const { events, notices } = useCalendarEvents()
  return useMemo(() => getCalendarNotifications(events, notices, currentUser), [events, notices, currentUser])
}
