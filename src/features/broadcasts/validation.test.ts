import { describe, expect, it } from 'vitest'
import { toLocalInputValue } from './format'
import type { Broadcast } from './types'
import { validateBroadcastForm, type BroadcastFormValues } from './validation'

const NOW = new Date('2026-12-26T10:00:00+08:00')
const local = (minutes: number) => toLocalInputValue(new Date(NOW.getTime() + minutes * 60_000))
const form = (overrides: Partial<BroadcastFormValues> = {}): BroadcastFormValues => ({
  message: '年終聚餐',
  button_text: '',
  link_url: '',
  start_mode: 'scheduled',
  start_at: local(60),
  end_at: local(120),
  ...overrides,
})
const DAY = 24 * 60
const live = { start_at: new Date(NOW.getTime() - 3_600_000).toISOString() } as Broadcast
const editingLive = { mode: 'edit', original: live, originalIsLive: true } as const

/** 和現在時間比較的情境：[說明, 表單, 其他選項, 示範模式（now 有值）的錯誤] */
const againstNow = [
  ['排程的開始時間已過', form({ start_at: local(-5) }), {}, { start_at: '開始時間不可早於現在' }],
  ['立即上線、結束時間已過', form({ start_mode: 'now', end_at: local(-5) }), {}, { end_at: '結束時間需晚於開始時間' }],
  ['立即上線、結束時間超過 30 天', form({ start_mode: 'now', end_at: local(30 * DAY + 5) }), {}, { end_at: '結束時間最多為開始後 30 天' }],
  ['播放中的廣播、結束時間已過', form({ end_at: local(-5) }), editingLive, { end_at: '結束時間需晚於現在' }],
] as const

describe('示範模式（now 是這台電腦的時間）', () => {
  it.each(againstNow)('%s：在前端擋下', (_name, values, options, errors) => {
    expect(validateBroadcastForm(values, { now: NOW, mode: 'create', ...options })).toEqual(errors)
  })
})

// spectra-scenario: broadcast-api / 不用這台電腦的時間判斷是否早於現在
describe('後端模式（now 是 null）', () => {
  it.each(againstNow)('%s：不在前端判斷，交給後端', (_name, values, options) => {
    expect(validateBroadcastForm(values, { now: null, mode: 'create', ...options })).toEqual({})
  })

  it.each([
    ['廣播文字必填', form({ message: ' ' }), {}, { message: '請輸入廣播文字' }],
    ['排程的開始時間必填', form({ start_at: '' }), {}, { start_at: '請選擇開始時間' }],
    ['開始時間格式錯誤', form({ start_at: 'abc' }), {}, { start_at: '請選擇開始時間' }],
    ['結束時間必填', form({ end_at: '' }), {}, { end_at: '請選擇結束時間' }],
    ['立即上線時結束時間必填', form({ start_mode: 'now', end_at: '' }), {}, { end_at: '請選擇結束時間' }],
    ['排程的結束不晚於開始', form({ end_at: local(60) }), {}, { end_at: '結束時間需晚於開始時間' }],
    ['排程的期間超過 30 天', form({ end_at: local(60 + 30 * DAY + 1) }), {}, { end_at: '結束時間最多為開始後 30 天' }],
    ['播放中的廣播、結束不晚於原開始時間', form({ end_at: local(-90) }), editingLive, { end_at: '結束時間需晚於開始時間' }],
    ['播放中的廣播、期間超過 30 天', form({ end_at: local(30 * DAY) }), editingLive, { end_at: '結束時間最多為開始後 30 天' }],
  ] as const)('%s：照樣在前端檢查', (_name, values, options, errors) => {
    expect(validateBroadcastForm(values, { now: null, mode: 'create', ...options })).toEqual(errors)
  })
})
