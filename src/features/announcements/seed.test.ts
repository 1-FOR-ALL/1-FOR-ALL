import { describe, expect, it } from 'vitest'
import { getAnnouncementStatus } from './logic'
import { createSeedAnnouncements, YEAR_END_PARTY_ANNOUNCEMENT_ID } from './seed'

const PARTY_START = new Date(2027, 0, 22, 18)

function party(now: Date) {
  const announcements = createSeedAnnouncements(now)
  const found = announcements.find((item) => item.id === YEAR_END_PARTY_ANNOUNCEMENT_ID)
  if (!found) throw new Error('找不到尾牙的範例公告')
  return { announcements, found }
}

function countByStatus(now: Date, status: string) {
  return createSeedAnnouncements(now).filter((item) => getAnnouncementStatus(item, now) === status).length
}

describe('尾牙的範例公告', () => {
  it('離尾牙還很久時首次載入：已發布，期間是載入前 13 天到後 17 天', () => {
    const now = new Date(2026, 11, 21, 10)
    const { found } = party(now)
    expect(found.status).toBe('published')
    expect(new Date(found.publish_at)).toEqual(new Date(2026, 11, 8, 9))
    expect(new Date(found.expire_at)).toEqual(new Date(2027, 0, 7, 18))
    expect(countByStatus(now, 'expired')).toBe(20)
  })

  it('尾牙前幾天首次載入：仍是已發布，但最晚在尾牙開始時下架', () => {
    const now = new Date(2027, 0, 20, 10)
    const { found } = party(now)
    expect(found.status).toBe('published')
    expect(new Date(found.expire_at)).toEqual(PARTY_START)
    expect(getAnnouncementStatus(found, PARTY_START)).toBe('expired')
  })

  it('尾牙隔天首次載入：已下架，其他公告不受影響', () => {
    const now = new Date(2027, 0, 23, 10)
    const { announcements, found } = party(now)
    expect(found.status).toBe('expired')
    expect(new Date(found.expire_at)).toEqual(PARTY_START)
    expect(countByStatus(now, 'expired')).toBe(21)
    expect(announcements).toHaveLength(38)
  })
})
