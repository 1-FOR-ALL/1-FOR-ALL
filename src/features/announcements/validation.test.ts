import { describe, expect, it } from 'vitest'
import { toLocalInputValue } from './format'
import type { Announcement } from './types'
import { validateAnnouncementForm, type AnnouncementFormValues } from './validation'

const NOW = new Date('2026-12-26T10:00:00+08:00')
const local = (minutes: number) => toLocalInputValue(new Date(NOW.getTime() + minutes * 60_000))
const form = (overrides: Partial<AnnouncementFormValues> = {}): AnnouncementFormValues => ({
  title: '年終聚餐',
  scope: 'company',
  department_id: '',
  publish_mode: 'scheduled',
  publish_at: local(60),
  expire_at: local(120),
  is_pinned: false,
  content: '12/30 晚上',
  ...overrides,
})
const published = { publish_at: new Date(NOW.getTime() - 3_600_000).toISOString() } as Announcement
const editingPublished = { mode: 'edit', original: published, originalIsPublished: true } as const

/** 和現在時間比較的情境：[說明, 表單, 其他選項, 示範模式（now 有值）的錯誤] */
const againstNow = [
  ['排程的發布時間已過', form({ publish_at: local(-5) }), {}, { publish_at: '發布時間不可早於現在' }],
  ['立即發布、下架時間已過', form({ publish_mode: 'now', expire_at: local(-5) }), {}, { expire_at: '下架時間不能早於發布時間' }],
  ['已發布的公告、下架時間已過', form({ expire_at: local(-5) }), editingPublished, { expire_at: '下架時間不能早於現在' }],
] as const

describe('示範模式（now 是這台電腦的時間）', () => {
  it.each(againstNow)('%s：在前端擋下', (_name, values, options, errors) => {
    expect(validateAnnouncementForm(values, { now: NOW, mode: 'create', ...options })).toEqual(errors)
  })
})

// spectra-scenario: announcement-api / 不用這台電腦的時間判斷是否早於現在
describe('後端模式（now 是 null）', () => {
  it.each(againstNow)('%s：不在前端判斷，交給後端', (_name, values, options) => {
    expect(validateAnnouncementForm(values, { now: null, mode: 'create', ...options })).toEqual({})
  })

  it.each([
    ['標題必填', form({ title: ' ' }), {}, { title: '請輸入標題' }],
    ['內文必填', form({ content: ' ' }), {}, { content: '請輸入內文' }],
    ['排程的發布時間必填', form({ publish_at: '' }), {}, { publish_at: '請選擇發布時間' }],
    ['發布時間格式錯誤', form({ publish_at: 'abc' }), {}, { publish_at: '請選擇發布時間' }],
    ['下架時間必填', form({ expire_at: '' }), {}, { expire_at: '請選擇下架時間' }],
    ['立即發布時下架時間必填', form({ publish_mode: 'now', expire_at: '' }), {}, { expire_at: '請選擇下架時間' }],
    ['排程的下架不晚於發布', form({ expire_at: local(60) }), {}, { expire_at: '下架時間不能早於發布時間' }],
    ['已發布的公告、下架不晚於原發布時間', form({ expire_at: local(-90) }), editingPublished, { expire_at: '下架時間不能早於發布時間' }],
  ] as const)('%s：照樣在前端檢查', (_name, values, options, errors) => {
    expect(validateAnnouncementForm(values, { now: null, mode: 'create', ...options })).toEqual(errors)
  })
})
