import { useMemo } from 'react'
import type { FeatureNotification } from '../../app/featureModules'
import { useCurrentUser } from '../../auth/currentUserContext'
import { departmentLabels, roleLabels, type User } from '../../types'
import { useCalendarEvents } from './calendarEventsContext'
import type { CalendarNotice } from './calendarState'

const NOTICE_ACTIONS = {
  created: '新增',
  updated: '編輯',
  added: '邀請你',
  removed: '將你移出',
  cancelled: '取消',
}

function formatSchedule({ date, time, endDate = date, endTime, allDay }: CalendarNotice['schedule']) {
  const dateOffset = date.slice(0, 4) === endDate.slice(0, 4) ? 5 : 0
  const start = date.slice(dateOffset).replaceAll('-', '/')
  const end = endDate.slice(dateOffset).replaceAll('-', '/')
  if (date === endDate) return allDay ? `${start} 全天` : `${start} ${time}–${endTime}`
  return allDay ? `${start}–${end} 全天` : `${start} ${time}–${end} ${endTime}`
}

export function getCalendarNotifications(notices: readonly CalendarNotice[], user: User): FeatureNotification[] {
  return notices
    .filter((notice) => notice.userId === user.id)
    .map((notice) => {
      const { name, department, role } = notice.actor
      const affiliation = department ? departmentLabels[department] : roleLabels[role]
      return {
        id: notice.id,
        title: `${affiliation}・${name}${NOTICE_ACTIONS[notice.kind]} ${formatSchedule(notice.schedule)}`,
        time: notice.time,
      }
    })
}

export function useCalendarNotifications(): readonly FeatureNotification[] {
  const { currentUser } = useCurrentUser()
  const { notices } = useCalendarEvents()
  return useMemo(() => getCalendarNotifications(notices, currentUser), [notices, currentUser])
}
