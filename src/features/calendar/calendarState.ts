import { mockUsers } from '../../mocks/users'
import type { User } from '../../types'
import { canChangeEventScope, canEditEvent, type CalendarEvent, type CalendarEventDraft } from './calendar'
import { canReceiveCalendarInvitation } from './utils/calendarInvitations'

type NoticeKind = 'created' | 'updated' | 'added' | 'removed' | 'cancelled'

export interface CalendarNotice {
  id: string
  eventId: string
  userId: number
  kind: NoticeKind
  schedule: Pick<CalendarEvent, 'date' | 'time' | 'endDate' | 'endTime' | 'allDay'>
  time: string
  actor: Pick<User, 'name' | 'department' | 'role'>
}

export interface CalendarState {
  events: CalendarEvent[]
  notices: CalendarNotice[]
}

type CalendarAction = { actor: User; noticeId: string; time: string } & (
  | { type: 'create'; event: CalendarEvent }
  | { type: 'update'; eventId: string; draft: CalendarEventDraft }
  | { type: 'cancel'; eventId: string }
)

function recipientIds(event: CalendarEvent, includeCreator = false) {
  return mockUsers
    .filter((user) => (includeCreator && user.id === event.creatorId) || canReceiveCalendarInvitation(event, user))
    .map(({ id }) => id)
}

export function initializeCalendar(events: CalendarEvent[]): CalendarState {
  return { events, notices: [] }
}

export function hasImportantEventChange(before: CalendarEvent, after: CalendarEvent) {
  return (
    before.date !== after.date ||
    (before.endDate ?? before.date) !== (after.endDate ?? after.date) ||
    (!(before.allDay && after.allDay) && (before.time !== after.time || before.endTime !== after.endTime)) ||
    Boolean(before.allDay) !== Boolean(after.allDay) ||
    before.repeat?.frequency !== after.repeat?.frequency ||
    before.repeat?.interval !== after.repeat?.interval ||
    before.scope !== after.scope ||
    (before.location ?? '') !== (after.location ?? '') ||
    (before.meetingLink ?? '') !== (after.meetingLink ?? '')
  )
}

export function noticeMarksEvent(kind: NoticeKind) {
  return kind !== 'removed' && kind !== 'cancelled'
}

export function calendarReducer(state: CalendarState, action: CalendarAction): CalendarState {
  const { name, department, role } = action.actor
  const appendNotice = (event: CalendarEvent, userId: number, kind: NoticeKind): CalendarNotice => ({
    id: action.noticeId,
    eventId: event.id,
    userId,
    kind,
    schedule: { date: event.date, time: event.time, endDate: event.endDate, endTime: event.endTime, allDay: event.allDay },
    time: action.time,
    actor: { name, department, role },
  })

  if (action.type === 'create') {
    if (state.events.some(({ id }) => id === action.event.id)) return state
    return {
      events: [...state.events, action.event],
      notices: [...state.notices, ...recipientIds(action.event).map((id) => appendNotice(action.event, id, 'created'))],
    }
  }

  const before = state.events.find(({ id }) => id === action.eventId)
  if (!before || !canEditEvent(before, action.actor)) return state
  const includeCreator = action.actor.id !== before.creatorId
  const beforeIds = recipientIds(before, includeCreator)
  const events = state.events.filter(({ id }) => id !== before.id)

  if (action.type === 'cancel') {
    return {
      events,
      notices: [
        ...state.notices.filter((notice) => notice.eventId !== before.id || !noticeMarksEvent(notice.kind)),
        ...beforeIds.filter((id) => id !== action.actor.id).map((id) => appendNotice(before, id, 'cancelled')),
      ],
    }
  }

  if (!canChangeEventScope(before, action.actor, action.draft.scope)) return state
  const after = { ...before, ...action.draft }
  const afterIds = recipientIds(after, includeCreator)
  const important = hasImportantEventChange(before, after)
  const removed = beforeIds.filter((id) => !afterIds.includes(id))
  const added = afterIds.filter((id) => !beforeIds.includes(id))
  const updated = important ? afterIds.filter((id) => beforeIds.includes(id)) : []
  const changed = new Set([...removed, ...added, ...updated.filter((id) => id !== action.actor.id)])
  const notices = state.notices.filter((notice) => notice.eventId !== before.id || !changed.has(notice.userId))

  for (const id of changed) {
    if (id === action.actor.id) continue
    if (removed.includes(id)) notices.push(appendNotice(before, id, 'removed'))
    else if (added.includes(id)) notices.push(appendNotice(after, id, 'added'))
    else notices.push(appendNotice(after, id, 'updated'))
  }

  return { events: state.events.map((event) => (event.id === after.id ? after : event)), notices }
}
