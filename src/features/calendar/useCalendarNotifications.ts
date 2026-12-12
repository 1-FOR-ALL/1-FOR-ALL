import { useMemo } from 'react'
import type { FeatureNotification } from '../../app/featureModules'
import { useCurrentUser } from '../../auth/currentUserContext'
import { departmentLabels, roleLabels, type User } from '../../types'
import { EVENT_SCOPE_LABELS } from './calendar'
import { useCalendarEvents } from './calendarEventsContext'
import { noticeMarksEvent, type CalendarState } from './calendarState'

const NOTICE_COPY = {
  created: { label: '新增行程', action: '建立' },
  updated: { label: '行程已更新', action: '更新' },
  added: { label: '受邀參加行程', action: '邀請你加入' },
  removed: { label: '已移出行程', action: '將你移出' },
  cancelled: { label: '行程已取消', action: '取消' },
}

export function getCalendarNotifications(
  events: CalendarState['events'],
  notices: CalendarState['notices'],
  user: User,
): FeatureNotification[] {
  return notices.flatMap((notice) => {
    if (notice.userId !== user.id) return []
    const { label, action } = NOTICE_COPY[notice.kind]
    const { name, department, role } = notice.actor
    const affiliation = department ? departmentLabels[department] : roleLabels[role]
    const message = `由 ${affiliation}・${name} ${action}`
    if (!noticeMarksEvent(notice.kind)) return [{ id: notice.id, title: `${label}：${notice.title}`, message, time: notice.time }]

    const event = events.find(({ id }) => id === notice.eventId)
    if (!event) return []
    const dates = event.endDate && event.endDate !== event.date ? `${event.date}～${event.endDate}` : event.date
    return [
      {
        id: notice.id,
        title: `${label}：${event.title}`,
        detail: `${EVENT_SCOPE_LABELS[event.scope]}｜${dates} ${event.allDay ? '全天' : event.time}`,
        message,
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
