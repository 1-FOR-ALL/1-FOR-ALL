import { describe, expect, it } from 'vitest'
import { announcementCreatorName } from './format'
import { canManageAnnouncement, getAnnouncementStatus } from './logic'
import type { Announcement, AnnouncementStatus } from './types'

const taipei = (text: string) => new Date(`${text.replace(' ', 'T')}:00+08:00`)
const record = (publish: string, expire: string, status?: AnnouncementStatus) => ({
  publish_at: taipei(publish).toISOString(),
  expire_at: taipei(expire).toISOString(),
  status,
})

const base: Announcement = {
  id: '1',
  title: '公告',
  content: '內文',
  scope: 'company',
  department_id: null,
  ...record('2026-12-01 09:00', '2026-12-20 18:00'),
  status: 'published',
  is_pinned: false,
  created_by: 8,
  created_at: '2026-12-01T01:00:00.000Z',
  updated_at: '2026-12-01T01:00:00.000Z',
}

describe('getAnnouncementStatus', () => {
  // spectra-scenario: announcement-management / 某個時間點的狀態 / 狀態表
  it.each([
    ['2026-11-30 12:00', 'scheduled'],
    ['2026-12-01 09:00', 'published'],
    ['2026-12-20 18:00', 'expired'],
  ])('紀錄沒有狀態時只看時間：%s → %s', (now, expected) => {
    expect(getAnnouncementStatus(record('2026-12-01 09:00', '2026-12-20 18:00'), taipei(now))).toBe(expected)
  })

  // spectra-scenario: announcement-management / 電腦時間比後端慢 / 紀錄的狀態與電腦時間
  it.each<[AnnouncementStatus, string, AnnouncementStatus]>([
    ['published', '2026-12-01 08:59', 'published'],
    ['scheduled', '2026-12-01 08:59', 'scheduled'],
    ['scheduled', '2026-12-01 09:00', 'published'],
    ['published', '2026-12-20 18:00', 'expired'],
  ])('紀錄的狀態是 %s、電腦時間 %s → %s', (status, now, expected) => {
    expect(getAnnouncementStatus(record('2026-12-01 09:00', '2026-12-20 18:00', status), taipei(now))).toBe(expected)
  })
})

describe('canManageAnnouncement', () => {
  const author = { id: 8, role: 'manager', department: 'sales' } as const
  const other = { id: 11, role: 'manager', department: 'marketing' } as const

  it('後端有回傳 can_manage 時以它為準', () => {
    expect(canManageAnnouncement(author, { ...base, can_manage: false })).toBe(false)
    expect(canManageAnnouncement(other, { ...base, can_manage: true })).toBe(true)
  })

  it('沒有 can_manage（示範模式）時依角色判斷：管理員全部、主管只有自己建立的', () => {
    expect(canManageAnnouncement(author, base)).toBe(true)
    expect(canManageAnnouncement(other, base)).toBe(false)
    expect(canManageAnnouncement({ id: 1, role: 'admin', department: null }, base)).toBe(true)
  })
})

describe('announcementCreatorName', () => {
  it('後端有回傳姓名時用後端的', () => {
    expect(announcementCreatorName({ created_by: 99, created_by_name: '王小明' })).toBe('王小明')
  })

  it('沒有時從示範人員名單查；查不到顯示「未知使用者」', () => {
    expect(announcementCreatorName({ created_by: 8 })).toBe('陳志豪')
    expect(announcementCreatorName({ created_by: 9999 })).toBe('未知使用者')
  })
})
