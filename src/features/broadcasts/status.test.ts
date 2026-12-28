import { describe, expect, it } from 'vitest'
import { getBroadcastStatus } from './status'
import type { Broadcast } from './types'

const NOW = new Date('2026-12-26T10:00:00+08:00')
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000).toISOString()
const make = (overrides: Partial<Broadcast>): Broadcast => ({
  id: '1',
  message: '測試',
  button_text: null,
  link_url: null,
  start_at: at(-60),
  end_at: at(60),
  status: 'live',
  ended_at: null,
  end_reason: null,
  created_by: 8,
  created_at: at(-60),
  updated_at: at(-60),
  ...overrides,
})

describe('getBroadcastStatus', () => {
  it('依時間判斷：還沒到開始時間是排程中，開始後是播放中，到了結束時間是已下線', () => {
    expect(getBroadcastStatus(make({ status: 'scheduled', start_at: at(5) }), NOW)).toBe('scheduled')
    expect(getBroadcastStatus(make({ status: 'scheduled', start_at: at(-5) }), NOW)).toBe('live')
    expect(getBroadcastStatus(make({ status: 'scheduled', start_at: at(0) }), NOW)).toBe('live')
    expect(getBroadcastStatus(make({ end_at: at(0) }), NOW)).toBe('ended')
    expect(getBroadcastStatus(make({ ended_at: at(-1) }), NOW)).toBe('ended')
  })

  // spectra-scenario: broadcast-bar / 電腦時間比後端慢
  it('記錄的狀態已經是播放中：這台電腦的時間還沒到開始時間，也視為播放中', () => {
    expect(getBroadcastStatus(make({ status: 'live', start_at: at(2) }), NOW)).toBe('live')
  })

  it('記錄的狀態是播放中，但這台電腦的時間已經過了結束時間：已下線', () => {
    expect(getBroadcastStatus(make({ status: 'live', start_at: at(-60), end_at: at(-1) }), NOW)).toBe('ended')
  })
})
