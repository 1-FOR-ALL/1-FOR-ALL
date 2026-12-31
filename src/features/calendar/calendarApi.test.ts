import { ApiError } from '../../lib/api/client'
import { recoverWrite } from './calendarApi'
import { savePersonal, removePersonal } from './calendarApi'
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

// spectra-scenario: calendar-api / Save and remove / Move
it('uses the returned ID, replaces the whole personal event and accepts 204', async () => {
  const api = vi.mocked(authorizedRequest)
  api.mockReset()
  const draft: CalendarEvent = {
    id: '42',
    title: 'A',
    scope: 'personal',
    date: '2026-05-01',
    endDate: '2026-05-02',
    time: '',
    endTime: '',
    allDay: true,
    description: 'D',
    meetingLink: 'https://example.com',
    location: 'L',
    repeat: { frequency: 'monthly', interval: 2 },
    canManage: true,
    createdBy: '14',
  }
  const row = {
    id: '42',
    created_by: '14',
    participants: [],
    scope: 'personal',
    can_manage: true,
    title: 'A',
    start_date: draft.date,
    end_date: draft.endDate,
    all_day: true,
  }
  api
    .mockResolvedValueOnce(row)
    .mockResolvedValueOnce({ ...row, start_date: '2026-05-02' })
    .mockResolvedValueOnce(undefined)
  const saved = await savePersonal(draft)
  expect(saved.id).toBe('42')
  const moved = await savePersonal({ ...draft, date: '2026-05-02' }, saved)
  expect(moved.date).toBe('2026-05-02')
  expect(api).toHaveBeenNthCalledWith(1, '/api/calendar/events', expect.objectContaining({ method: 'POST' }))
  expect(api).toHaveBeenNthCalledWith(
    2,
    '/api/calendar/events/42',
    expect.objectContaining({
      method: 'PUT',
      body: {
        title: 'A',
        description: 'D',
        location: 'L',
        meeting_link: 'https://example.com',
        start_date: '2026-05-02',
        end_date: '2026-05-02',
        all_day: true,
        start_time: null,
        end_time: null,
        repeat: { frequency: 'monthly', interval: 2 },
        scope: 'personal',
        department_id: null,
        participant_ids: [],
      },
    }),
  )
  await removePersonal(moved)
  expect(api).toHaveBeenLastCalledWith('/api/calendar/events/42', { method: 'DELETE' })
})

// spectra-scenario: calendar-api / Failed save / Errors
it('checks uncertain writes with GET and never resends them', async () => {
  const api = vi.mocked(authorizedRequest)
  const event: CalendarEvent = {
    id: '42',
    title: 'A',
    scope: 'personal',
    date: '2026-05-29',
    endDate: '2026-05-30',
    time: '',
    endTime: '',
    allDay: true,
    canManage: true,
  }
  api
    .mockReset()
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce({ id: '42', participants: [], can_manage: true, scope: 'personal', title: 'A', start_date: event.date })
  const timeout = new ApiError(0, 'timeout')
  expect((await recoverWrite(timeout, event)).kind).toBe('review')
  expect(api.mock.calls[0][0]).toBe('/api/calendar/events?from=2026-05-29&to=2026-05-29')
  expect((await recoverWrite(timeout, null, event)).kind).toBe('review')
  expect(api.mock.calls[1][0]).toBe('/api/calendar/events/42')
  expect(api).toHaveBeenCalledTimes(2)
  for (const status of [400, 401, 403, 404]) {
    const result = await recoverWrite(new ApiError(status, 'error'), event)
    expect(result.kind).toBe(status === 400 ? 'draft' : 'discard')
  }
  expect(api).toHaveBeenCalledTimes(2)
})
// spectra-scenario: calendar-api / Verify creation by start date / Long event
it('limits a long creation lookup to its first day and checks only personal matches', async () => {
  const api = vi.mocked(authorizedRequest).mockReset()
  const draft = {
    scope: 'personal' as const,
    title: 'annual',
    date: '2027-01-01',
    endDate: '2028-02-01',
    allDay: true,
    time: '',
    endTime: '',
  }
  const row = {
    id: '42',
    created_by: '14',
    participants: [],
    scope: 'personal',
    title: 'annual',
    start_date: draft.date,
    end_date: draft.endDate,
    all_day: true,
  }
  api.mockResolvedValueOnce([row, { ...row, id: '43', scope: 'company' }, { ...row, id: '44', start_date: '2026-12-31' }])
  const result = await recoverWrite(new ApiError(0, 'timeout'), draft)
  expect(result.kind).toBe('review')
  expect(result.message).toContain('1 筆')
  expect(api.mock.calls.map(([path]) => path)).toEqual(['/api/calendar/events?from=2027-01-01&to=2027-01-01'])
})
// spectra-scenario: calendar-api / Form feedback / Past start
it('does not render raw English validation responses', async () => {
  const past = await recoverWrite(new ApiError(400, 'The start time has already passed', 'START_IN_PAST'), null)
  expect(past.message).toContain('開始時間')
  const unknown = await recoverWrite(
    new ApiError(400, 'invalid payload', undefined, [{ field: 'unknown', message: 'Invalid input' }]),
    null,
  )
  expect(unknown.message).toBe('請檢查行程欄位後再試。')
})
