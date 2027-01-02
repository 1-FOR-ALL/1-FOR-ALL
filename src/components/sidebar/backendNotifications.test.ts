import { describe, expect, it } from 'vitest'
import type { BackendNotification } from '../../app/featureModules'
import { ApiError } from '../../lib/api/client'
import { parseBackendNotifications, toBellNotification } from './backendNotifications'

/** 後端 GET /api/notifications 一筆的原始格式 */
function raw(overrides: Record<string, unknown> = {}) {
  return {
    id: '12',
    type: 'file_dispatched',
    title: '報告.pdf',
    target_id: '34',
    data: { count: 1 },
    actor: { id: '2', name: '王小明', department: '資訊部', job_grade: '主管' },
    is_read: false,
    created_at: '2027-01-01T01:00:00.000Z',
    ...overrides,
  }
}

const notice: BackendNotification = {
  id: '12',
  type: 'file_dispatched',
  title: '報告.pdf',
  targetId: '34',
  data: { count: 1 },
  actor: { id: '2', name: '王小明', department: '資訊部', jobGrade: '主管' },
  isRead: false,
  createdAt: '2027-01-01T01:00:00.000Z',
}

describe('parseBackendNotifications', () => {
  it('把後端欄位轉成前端欄位', () => {
    expect(parseBackendNotifications([raw()])).toEqual([notice])
  })

  it('數字 id 轉成字串；data 不是物件時為 {}；actor 格式不對時為 null；target_id 為 null 時保留 null', () => {
    const [item] = parseBackendNotifications([raw({ id: 12, target_id: null, data: null, actor: 'x', is_read: true })])
    expect(item).toMatchObject({ id: '12', targetId: null, data: {}, actor: null, isRead: true })
  })

  it('actor 的部門與職級可以是 null', () => {
    const [item] = parseBackendNotifications([raw({ actor: { id: 2, name: '王小明', department: null, job_grade: null } })])
    expect(item.actor).toEqual({ id: '2', name: '王小明', department: null, jobGrade: null })
  })

  // spectra-scenario: notification-bell / Malformed item is skipped
  it('缺 created_at 的項目略過，其他項目照常', () => {
    const items = parseBackendNotifications([raw({ id: '1', created_at: undefined }), raw({ id: '2' })])
    expect(items.map(({ id }) => id)).toEqual(['2'])
  })

  it.each([
    ['id', { id: undefined }],
    ['id 為空字串', { id: '' }],
    ['type', { type: undefined }],
    ['title', { title: 3 }],
    ['created_at 不是時間', { created_at: 'yesterday' }],
  ])('缺少或格式錯誤的 %s 會略過', (_, overrides) => {
    expect(parseBackendNotifications([raw(overrides), 'not an object'])).toEqual([])
  })

  it('回應不是陣列時丟出狀態 0 的 ApiError', () => {
    expect(() => parseBackendNotifications({ data: [] })).toThrow(ApiError)
    expect(() => parseBackendNotifications(undefined)).toThrow(ApiError)
  })
})

describe('toBellNotification', () => {
  // spectra-scenario: notification-bell / Registered type uses the module's text
  it('有模組註冊的 type 用模組的文字，時間用 createdAt', () => {
    const formatters = {
      file_dispatched: (n: BackendNotification) => ({
        title: `${n.actor?.name} 派發了 1 個檔案給你`,
        detail: '檔案管理',
        message: n.title,
      }),
    }
    expect(toBellNotification(notice, formatters)).toEqual({
      id: '12',
      title: '王小明 派發了 1 個檔案給你',
      detail: '檔案管理',
      message: '報告.pdf',
      time: '2027-01-01T01:00:00.000Z',
    })
  })

  // spectra-scenario: notification-bell / Unregistered or failing type falls back to the backend title
  it.each([
    ['沒有模組註冊', {}],
    [
      '函式拋錯',
      {
        calendar_added: () => {
          throw new Error('boom')
        },
      },
    ],
    ['函式回傳 null', { calendar_added: () => null }],
    ['函式回傳的標題不是字串', { calendar_added: () => ({ title: undefined as unknown as string }) }],
  ])('%s時以後端 title 為標題', (_, formatters) => {
    const calendar = { ...notice, type: 'calendar_added', title: '部門會議' }
    expect(toBellNotification(calendar, formatters)).toEqual({ id: '12', title: '部門會議', time: '2027-01-01T01:00:00.000Z' })
  })
})
