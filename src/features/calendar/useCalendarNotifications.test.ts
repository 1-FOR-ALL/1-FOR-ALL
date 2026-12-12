import { describe, expect, it } from 'vitest'
import { mockUsers } from '../../mocks/users'
import type { CalendarEvent } from './calendar'
import { calendarReducer, initializeCalendar, type CalendarState } from './calendarState'
import { getCalendarNotifications } from './useCalendarNotifications'

const [admin, manager, invitee, otherEmployee] = mockUsers
const company: CalendarEvent = {
  id: 'company-event',
  creatorId: manager.id,
  scope: 'company',
  title: '全員會議',
  date: '2026-12-20',
  time: '10:00',
  endTime: '11:00',
}
const time = '2026-12-13T01:00:00.000Z'
const changeTime = '2026-12-13T02:00:00.000Z'
const create = (event: CalendarEvent) =>
  calendarReducer(initializeCalendar([]), { type: 'create', actor: manager, event, noticeId: event.id, time })
const notifications = ({ events, notices }: CalendarState, user: (typeof mockUsers)[number]) =>
  getCalendarNotifications(events, notices, user)
const department: CalendarEvent = {
  ...company,
  id: 'department-event',
  scope: 'department',
  title: '跨部門會議',
  participants: [manager.name, invitee.name, '王小明'],
}

describe('calendar bell notifications', () => {
  it('notifies every company member except the creator, including an admin who did not create the event', () => {
    const state = create(company)
    expect(notifications(state, manager)).toEqual([])
    for (const user of mockUsers.filter(({ id }) => id !== manager.id)) {
      expect(notifications(state, user)).toEqual([
        { id: company.id, title: '新增行程：全員會議', detail: '全公司｜2026-12-20 10:00', message: '由 人資部・李美玲 建立', time },
      ])
    }
  })

  it('only notifies selected department participants other than the creator', () => {
    const state = create(department)
    const recipients = mockUsers.filter((user) => notifications(state, user).length > 0)
    expect(recipients.map(({ name }) => name)).toEqual([invitee.name, '王小明'])
    expect(notifications(state, admin)).toEqual([])
  })

  it('skips personal events and demo events without a creation time', () => {
    const personal: CalendarEvent = { ...company, id: 'personal-event', scope: 'personal' }
    expect(notifications(create(personal), invitee)).toEqual([])
    expect(notifications(initializeCalendar([company]), invitee)).toEqual([])
  })

  it('renotifies a recurring series once for important changes and quietly applies copy edits', () => {
    const recurring: CalendarEvent = { ...department, repeat: { frequency: 'weekly', interval: 1 } }
    const state = create(recurring)
    const edit = { type: 'update', eventId: recurring.id, noticeId: 'edit', time: changeTime, actor: manager } as const
    const typo = calendarReducer(state, { ...edit, draft: { ...recurring, title: '新標題', description: '文字修正' } })
    expect(notifications(typo, invitee)).toEqual([
      { id: recurring.id, title: '新增行程：新標題', detail: '部門｜2026-12-20 10:00', message: '由 人資部・李美玲 建立', time },
    ])
    const rescheduled = calendarReducer(typo, { ...edit, actor: admin, draft: { ...typo.events[0], allDay: true, endDate: '2026-12-21' } })
    expect(notifications(rescheduled, invitee)).toEqual([
      {
        id: 'edit',
        title: '行程已更新：新標題',
        detail: '部門｜2026-12-20～2026-12-21 全天',
        message: '由 管理員・張雅婷 更新',
        time: changeTime,
      },
    ])
  })

  it('routes added, removed and remaining participants separately when the meeting link also changes', () => {
    const crossDepartmentInvitee = mockUsers.find(({ name }) => name === '王小明')!
    const state = calendarReducer(create(department), {
      type: 'update',
      eventId: department.id,
      actor: manager,
      noticeId: 'participants-change',
      time: changeTime,
      draft: { ...department, participants: [invitee.name, otherEmployee.name], meetingLink: 'https://example.com/meeting' },
    })
    expect(notifications(state, otherEmployee)[0]?.title).toBe('受邀參加行程：跨部門會議')
    expect(notifications(state, otherEmployee)[0]?.message).toBe('由 人資部・李美玲 邀請你加入')
    expect(notifications(state, crossDepartmentInvitee)).toEqual([
      { id: 'participants-change', title: '已移出行程：跨部門會議', message: '由 人資部・李美玲 將你移出', time: changeTime },
    ])
    expect(notifications(state, invitee)[0]?.title).toBe('行程已更新：跨部門會議')
    expect(notifications(state, admin)).toEqual([])
  })

  it('sends cancellations only once to the last set of recipients and excludes the actor', () => {
    const state = create(company)
    const cancel = { type: 'cancel', eventId: company.id, actor: admin, noticeId: 'cancel', time: changeTime } as const
    const cancelled = calendarReducer(state, cancel)
    expect(cancelled.events).toEqual([])
    expect(notifications(cancelled, admin)).toEqual([])
    expect(notifications(cancelled, manager)).toEqual([])
    expect(notifications(cancelled, invitee)).toEqual([
      { id: 'cancel', title: '行程已取消：全員會議', message: '由 管理員・張雅婷 取消', time: changeTime },
    ])
    expect(calendarReducer(cancelled, cancel)).toBe(cancelled)
    expect(calendarReducer(state, { ...cancel, actor: invitee })).toBe(state)
  })
})
