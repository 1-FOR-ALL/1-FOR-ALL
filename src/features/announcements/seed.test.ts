import { describe, expect, it } from 'vitest'
import { getAnnouncementStatus } from './logic'
import { createSeedAnnouncements, YEAR_END_PARTY_ANNOUNCEMENT_ID, YEAR_END_PARTY_AT } from './seed'

/** 尾牙開始：台北時間 2027/01/22 18:00。測試裡的時間都寫成含 +08:00 的字串，換時區跑也是同一個時間點 */
const PARTY_START_UTC = '2027-01-22T10:00:00.000Z'
const taipei = (text: string) => new Date(`${text}+08:00`)
const HOUR = 60 * 60 * 1000

function party(now: Date) {
  const announcements = createSeedAnnouncements(now)
  const found = announcements.find((item) => item.id === YEAR_END_PARTY_ANNOUNCEMENT_ID)
  if (!found) throw new Error('找不到尾牙的範例公告')
  return { announcements, found }
}

const countByStatus = (now: Date, status: string) =>
  createSeedAnnouncements(now).filter((item) => getAnnouncementStatus(item, now) === status).length

describe('尾牙的範例公告', () => {
  it('尾牙開始時間是固定的時間點，不隨裝置時區改變', () => {
    expect(new Date(YEAR_END_PARTY_AT).toISOString()).toBe(PARTY_START_UTC)
  })

  it.each(['2026-12-19T10:00:00', '2026-12-21T10:00:00'])('離尾牙還很久時首次載入（%s）：已發布，期間不受尾牙時間影響', (text) => {
    const now = taipei(text)
    const { found } = party(now)
    expect(found.status).toBe('published')
    expect(found.is_pinned).toBe(true)
    // 載入前 13 天 09:00 到後 17 天 18:00（整點是裝置當地時間），相差 30 天又 9 小時
    expect(Date.parse(found.expire_at) - Date.parse(found.publish_at)).toBe((30 * 24 + 9) * HOUR)
    expect(Date.parse(found.expire_at)).toBeLessThan(Date.parse(PARTY_START_UTC))
    expect(countByStatus(now, 'expired')).toBe(20)
  })

  it('尾牙前幾天首次載入：刊登到台北時間 1/22 17:59:59，18:00 起下架', () => {
    const now = taipei('2027-01-20T10:00:00')
    const { found } = party(now)
    expect(found.expire_at).toBe(PARTY_START_UTC)
    expect(found.status).toBe('published')
    expect(getAnnouncementStatus(found, taipei('2027-01-22T17:59:59'))).toBe('published')
    expect(getAnnouncementStatus(found, taipei('2027-01-22T18:00:00'))).toBe('expired')
  })

  it('台北時間 1/23 09:00 首次載入：已下架，其他公告不受影響', () => {
    const now = taipei('2027-01-23T09:00:00')
    const { announcements, found } = party(now)
    expect(found.status).toBe('expired')
    expect(found.expire_at).toBe(PARTY_START_UTC)
    expect(countByStatus(now, 'expired')).toBe(21)
    expect(announcements).toHaveLength(38)
  })

  it('尾牙過後很久才首次載入：建立、更新、發布時間的先後順序不變', () => {
    const { found } = party(taipei('2027-06-01T10:00:00'))
    expect(found.expire_at).toBe(PARTY_START_UTC)
    expect(Date.parse(found.expire_at) - Date.parse(found.publish_at)).toBe((30 * 24 + 9) * HOUR)
    expect(Date.parse(found.created_at)).toBeLessThan(Date.parse(found.updated_at))
    expect(Date.parse(found.updated_at)).toBeLessThan(Date.parse(found.publish_at))
  })
})
