import { canViewEvent, canEditEvent, type CalendarEvent } from './calendar'
import { mockUsers } from '../../mocks/users'
import { expect, it, vi } from 'vitest'
import { authorizedRequest } from '../../auth/authApi'
import { listEvents } from './calendarApi'

vi.mock('../../auth/authApi', () => ({ authorizedRequest: vi.fn() }))

// spectra-scenario: calendar-api / Authorized calendar reads / Range coverage
it('preserves inclusive company dates and string identities', async () => {
  vi.mocked(authorizedRequest).mockResolvedValueOnce([
    {
      id: '9007199254740993',
      created_by: '42',
      scope: 'department',
      title: 'meeting',
      start_date: '2026-01-30',
      end_date: '2026-01-31',
      all_day: true,
      start_time: null,
      end_time: null,
      participants: [{ employee_id: '15', name: 'B' }],
      meeting_link: null,
      repeat: null,
      can_manage: false,
    },
  ])
  const events = await listEvents('2026-01-01', '2027-01-02')
  expect(events[0]).toMatchObject({
    id: '9007199254740993',
    createdBy: '42',
    date: '2026-01-30',
    endDate: '2026-01-31',
    time: '',
    endTime: '',
    participantIds: ['15'],
    meetingLink: '',
  })
  await expect(listEvents('2026-01-01', '2027-01-03')).rejects.toThrow()
  expect(authorizedRequest).toHaveBeenCalledTimes(1)
})

// spectra-scenario: calendar-api / Department visibility / Invite
// spectra-scenario: calendar-api / Private owner boundary / Privacy
it('uses the authorized list even with identical names and mixed IDs', () => {
  const user = mockUsers[0]
  const event: CalendarEvent = {
    id: '42',
    createdBy: String(user.id),
    canManage: true,
    scope: 'personal',
    date: '2026-01-30',
    time: '',
    endTime: '',
    title: 'private',
  }
  expect(canViewEvent(event, user)).toBe(true)
  expect(canViewEvent({ ...event, scope: 'department', participants: ['same'] }, { ...user, role: 'employee', name: 'different' })).toBe(
    true,
  )
  expect(canEditEvent({ ...event, scope: 'company' }, { ...user, role: 'admin' })).toBe(false)
  expect(canEditEvent({ ...event, canManage: undefined }, user)).toBe(false)
})
