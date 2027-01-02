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
  read
    .mockResolvedValue([])
    .mockResolvedValueOnce(rows)
    .mockResolvedValueOnce([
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

// spectra-scenario: calendar-inbox-export / Invitation reads / Ended participation
it('honors read cancellation and removal across pages without hiding a later invitation', async () => {
  const rows = Array.from({ length: 100 }, (_, i) => ({ id: 200 - i, type: 'other', target_id: 78, is_read: false }))
  rows[0].type = 'calendar_added'
  vi.mocked(authorizedRequest)
    .mockResolvedValueOnce(rows)
    .mockResolvedValueOnce([
      { id: 4, type: 'calendar_added', target_id: 78, is_read: false },
      { id: 3, type: 'calendar_created', target_id: 77, is_read: false },
    ])
    .mockResolvedValueOnce([{ id: 199, type: 'calendar_removed', target_id: 78, is_read: true }])
    .mockResolvedValueOnce([{ id: 198, type: 'calendar_cancelled', target_id: 77, is_read: false }])
  expect([...(await readInvitations(new AbortController().signal))]).toEqual([['78', ['200']]])
  expect(vi.mocked(authorizedRequest).mock.calls[2][0]).toContain('unread=false')
})

it('skips historical queries when no unread invitation exists', async () => {
  const api = vi.mocked(authorizedRequest).mockResolvedValue([])
  await readInvitations(new AbortController().signal)
  expect(api).toHaveBeenCalledTimes(1)
  expect(api.mock.calls[0][0]).toContain('unread=true')
})

it('stops both history scans once older than the oldest invitation', async () => {
  const api = vi.mocked(authorizedRequest).mockImplementation(async (url) => {
    if (url.includes('unread=true')) return [{ id: 1499, type: 'calendar_added', target_id: 8, is_read: false }]
    const params = new URL(url, 'https://api.test').searchParams
    const last = Number(params.get('before') ?? 1501)
    return Array.from({ length: Math.min(100, last - 1) }, (_, i) => ({
      id: last - i - 1,
      type: params.get('type'),
      target_id: 9,
      is_read: true,
    }))
  })
  expect([...(await readInvitations(new AbortController().signal))]).toEqual([['8', ['1499']]])
  expect(api).toHaveBeenCalledTimes(3)
})
