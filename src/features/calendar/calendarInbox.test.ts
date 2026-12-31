import { expect, it, vi, afterEach } from 'vitest'
import { authorizedRequest } from '../../auth/authApi'
import { readInvitations } from './useRemoteInvitations'

vi.mock('../../auth/authApi', () => ({ authorizedRequest: vi.fn() }))
afterEach(() => {
  vi.resetAllMocks()
})

// spectra-scenario: calendar-inbox-export / Invitation reads / Open invitation
it('pages past other modules and groups only unread calendar invitations by event', async () => {
  const read = vi.mocked(authorizedRequest)
  const rows = Array.from({ length: 100 }, (_, i) => ({ id: 200 - i, type: 'other', target_id: 8, is_read: false }))
  rows[0].type = 'calendar_created'
  read.mockResolvedValueOnce(rows).mockResolvedValueOnce([
    { id: 98, type: 'calendar_added', target_id: '8', is_read: false },
    { id: 97, type: 'calendar_updated', target_id: 8, is_read: false },
    { id: 96, type: 'calendar_cancelled', target_id: 9, is_read: false },
    { id: 95, type: 'calendar_added', target_id: 9, is_read: true },
  ])
  const result = await readInvitations(new AbortController().signal)
  expect([...result]).toEqual([['8', ['200', '98', '97']]])
  expect(read.mock.calls[1][0]).toContain('before=101')
})

it('rejects invalid notice IDs before building a read URL', async () => {
  vi.mocked(authorizedRequest).mockResolvedValueOnce([{ id: null, type: 'calendar_added', target_id: 8, is_read: false }])
  await expect(readInvitations(new AbortController().signal)).rejects.toThrow()
})
