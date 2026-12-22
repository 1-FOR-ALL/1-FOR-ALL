import { describe, expect, it } from 'vitest'
import { createSeedBroadcasts } from './seed'
import { getBroadcastStatus } from './status'

const PARTY_START = new Date(2027, 0, 22, 18)

function party(now: Date) {
  const broadcasts = createSeedBroadcasts(now)
  const found = broadcasts.find((item) => item.message.includes('尾牙報名'))
  if (!found) throw new Error('找不到尾牙報名的範例廣播')
  return { broadcasts, found }
}

describe('尾牙報名的範例廣播', () => {
  it('離尾牙還很久時首次載入：播放中，期間是載入前 3 天到後 7 天', () => {
    const now = new Date(2026, 11, 21, 10)
    const { broadcasts, found } = party(now)
    expect(getBroadcastStatus(found, now)).toBe('live')
    expect(new Date(found.start_at)).toEqual(new Date(2026, 11, 18, 9))
    expect(new Date(found.end_at)).toEqual(new Date(2026, 11, 28, 18))
    expect(broadcasts.filter((item) => getBroadcastStatus(item, now) === 'live')).toHaveLength(3)
  })

  it('尾牙前幾天首次載入：還在播放，但最晚播到尾牙開始', () => {
    const now = new Date(2027, 0, 20, 10)
    const { found } = party(now)
    expect(getBroadcastStatus(found, now)).toBe('live')
    expect(new Date(found.end_at)).toEqual(PARTY_START)
    expect(getBroadcastStatus(found, PARTY_START)).toBe('ended')
  })

  it('尾牙隔天首次載入：已下線（到期），其他兩則仍播放中', () => {
    const now = new Date(2027, 0, 23, 10)
    const { broadcasts, found } = party(now)
    expect(found.status).toBe('ended')
    expect(found.end_reason).toBe('expired')
    expect(found.ended_at).toBe(found.end_at)
    expect(new Date(found.end_at)).toEqual(PARTY_START)
    expect(broadcasts.filter((item) => getBroadcastStatus(item, now) === 'live')).toHaveLength(2)
    expect(broadcasts).toHaveLength(23)
  })
})
