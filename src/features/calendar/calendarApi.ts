import { departmentLabels, type Department } from '../../types'
import { authorizedRequest } from '../../auth/authApi'
import type { CalendarEvent } from './calendar'

type EventRow = {
  id: string | number
  created_by: string | number
  created_by_name: string
  participants: { employee_id: string; name: string }[]
  can_manage: boolean
  title: string
  scope: CalendarEvent['scope']
  department: string | null
  description: string | null
  meeting_link: string | null
  location: string | null
  start_date: string
  end_date: string
  all_day: boolean
  start_time: string | null
  end_time: string | null
  repeat: CalendarEvent['repeat'] | null
}

function displayDepartment(code: string | null) {
  if (!code) return undefined
  return Object.hasOwn(departmentLabels, code) ? departmentLabels[code as Department] : code
}

export function fromRow(row: EventRow): CalendarEvent {
  return {
    id: String(row.id),
    createdBy: String(row.created_by),
    creator: row.created_by_name,
    participantIds: row.participants.map((p) => String(p.employee_id)),
    participants: row.participants.map((p) => p.name),
    canManage: row.can_manage === true,
    title: row.title,
    scope: row.scope,
    department: displayDepartment(row.department),
    description: row.description ?? '',
    meetingLink: row.meeting_link ?? '',
    location: row.location ?? '',
    date: row.start_date,
    endDate: row.end_date,
    allDay: row.all_day,
    time: row.start_time ?? '',
    endTime: row.end_time ?? '',
    repeat: row.repeat ?? undefined,
  }
}

export const eventsPath = '/api/calendar/events'
export async function listEvents(from: string, to: string, signal?: AbortSignal) {
  const days = (Date.parse(to) - Date.parse(from)) / 86400000
  if (!Number.isInteger(days) || days < 0 || days > 366 || from < '2000-01-01' || to > '2100-12-31')
    throw new RangeError('查詢日期超出範圍')
  const rows = await authorizedRequest<EventRow[]>(eventsPath + '?' + new URLSearchParams({ from, to }), { signal })
  return rows.map(fromRow)
}

export function queryRange(from: string, to: string) {
  return [from < '2000-01-01' ? '2000-01-01' : from, to > '2100-12-31' ? '2100-12-31' : to].join('|')
}
