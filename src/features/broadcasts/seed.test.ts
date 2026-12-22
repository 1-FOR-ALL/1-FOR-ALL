import { describe, expect, it } from 'vitest'
import { createSeedBroadcasts } from './seed'
import { getBroadcastStatus } from './status'

/** 尾牙開始：台北時間 2027/01/22 18:00。測試裡的時間都寫成含 +08:00 的字串，換時區跑也是同一個時間點 */
const PARTY_START_UTC = '2027-01-22T10:00:00.000Z'
const taipei = (text: string) => new Date(`${text}+08:00`)

function party(now: Date) {
  const broadcasts = createSeedBroadcasts(now)
  const found = broadcasts.find((item) => item.message.includes('尾牙報名'))
  if (!found) throw new Error('找不到尾牙報名的範例廣播')
  return { broadcasts, found }
}

const liveCount = (now: Date) => createSeedBroadcasts(now).filter((item) => getBroadcastStatus(item, now) === 'live').length

describe('尾牙報名的範例廣播', () => {
  it.each(['2026-12-19T10:00:00', '2026-12-21T10:00:00'])('離尾牙還很久時首次載入（%s）：播放中，期間不受尾牙時間影響', (text) => {
    const now = taipei(text)
    const { found } = party(now)
    expect(getBroadcastStatus(found, now)).toBe('live')
    expect(found.button_text).toBe('立即報名')
    // 載入前 3 天 09:00 到後 7 天 18:00（整點是裝置當地時間），相差 10 天又 9 小時
    expect(Date.parse(found.end_at) - Date.parse(found.start_at)).toBe((10 * 24 + 9) * 60 * 60 * 1000)
    expect(Date.parse(found.end_at)).toBeLessThan(Date.parse(PARTY_START_UTC))
    expect(found.created_at).toBe(found.start_at)
    expect(liveCount(now)).toBe(3)
  })

  it('尾牙前幾天首次載入：播到台北時間 1/22 17:59:59，18:00 起下線', () => {
    const now = taipei('2027-01-20T10:00:00')
    const { found } = party(now)
    expect(found.end_at).toBe(PARTY_START_UTC)
    expect(Date.parse(found.start_at)).toBeLessThan(now.getTime())
    expect(getBroadcastStatus(found, now)).toBe('live')
    expect(getBroadcastStatus(found, taipei('2027-01-22T17:59:59'))).toBe('live')
    expect(getBroadcastStatus(found, taipei('2027-01-22T18:00:00'))).toBe('ended')
  })

  it('台北時間 1/23 09:00 首次載入：已下線（到期），其他兩則仍播放中', () => {
    const now = taipei('2027-01-23T09:00:00')
    const { broadcasts, found } = party(now)
    expect(found.status).toBe('ended')
    expect(found.end_reason).toBe('expired')
    expect(found.end_at).toBe(PARTY_START_UTC)
    expect(found.ended_at).toBe(PARTY_START_UTC)
    expect(liveCount(now)).toBe(2)
    expect(broadcasts).toHaveLength(23)
  })

  it('尾牙過後很久才首次載入：開始時間仍早於結束時間', () => {
    const { found } = party(taipei('2027-06-01T10:00:00'))
    expect(found.end_at).toBe(PARTY_START_UTC)
    expect(Date.parse(found.end_at) - Date.parse(found.start_at)).toBe((10 * 24 + 9) * 60 * 60 * 1000)
  })
})
