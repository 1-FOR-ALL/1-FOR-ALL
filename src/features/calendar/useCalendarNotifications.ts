import { useMemo } from 'react'
import type { FeatureNotification, NotificationFormatter } from '../../app/featureModules'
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

function noticeTitle(affiliation: string, name: string, kind: CalendarNotice['kind'], schedule: CalendarNotice['schedule']) {
  return `${affiliation}・${name}${NOTICE_ACTIONS[kind]} ${formatSchedule(schedule)}`
}

function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function isTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

function lookupLabel(labels: Record<string, string>, key: string | null) {
  return key && Object.hasOwn(labels, key) ? labels[key] : undefined
}

function formatNotice(kind: CalendarNotice['kind']): NotificationFormatter {
  return ({ actor, data, title }) => {
    if (!actor?.name.trim()) return null
    const { department, jobGrade, name } = actor
    // 沿用登入的職等規則：管理員不帶部門，其餘優先顯示可辨識的部門。
    const grade = jobGrade?.trim().toLowerCase()
    const role = grade === 'admin' || grade === 'manager' ? grade : grade ? 'employee' : null
    const unit = role === 'admin' ? null : lookupLabel(departmentLabels, department?.trim().toLowerCase() ?? null)
    const affiliation = unit ?? (role && roleLabels[role])
    if (!affiliation) return null

    const { start_date: date, end_date: endDate, start_time: time, end_time: endTime, all_day: allDay } = data
    if (!isDate(date) || !isDate(endDate) || endDate < date || typeof allDay !== 'boolean') return null
    if (allDay) return { title: noticeTitle(affiliation, name, kind, { date, endDate, allDay, time: '', endTime: '' }), detail: title }
    if (!isTime(time) || !isTime(endTime) || (date === endDate && time >= endTime)) return null
    return { title: noticeTitle(affiliation, name, kind, { date, endDate, allDay, time, endTime }), detail: title }
  }
}

export const calendarNotificationTypes = {
  calendar_created: formatNotice('created'),
  calendar_updated: formatNotice('updated'),
  calendar_added: formatNotice('added'),
  calendar_removed: formatNotice('removed'),
  calendar_cancelled: formatNotice('cancelled'),
}

export function getCalendarNotifications(notices: readonly CalendarNotice[], user: User): FeatureNotification[] {
  return notices
    .filter((notice) => notice.userId === user.id)
    .map((notice) => {
      const { name, department, role } = notice.actor
      const affiliation = department ? departmentLabels[department] : roleLabels[role]
      return {
        id: notice.id,
        title: noticeTitle(affiliation, name, notice.kind, notice.schedule),
        time: notice.time,
      }
    })
}

export function useCalendarNotifications(): readonly FeatureNotification[] {
  const { currentUser } = useCurrentUser()
  const { notices } = useCalendarEvents()
  return useMemo(() => getCalendarNotifications(notices, currentUser), [notices, currentUser])
}
