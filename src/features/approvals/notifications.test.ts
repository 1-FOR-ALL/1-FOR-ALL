import { describe, expect, it } from 'vitest'
import type { BackendNotification } from '../../app/featureModules'
import { featureModule } from './module'
import { formatRejectedNotification, formatReturnedNotification } from './notifications'

function notice(overrides: Partial<BackendNotification> = {}): BackendNotification {
  return {
    id: '2',
    type: 'approval_returned',
    title: '出差申請',
    targetId: '6',
    data: { number: 'SF-20261231-001', comment: '請補附件' },
    actor: { id: '2', name: '林雅婷', department: 'hr', jobGrade: 'manager' },
    isRead: false,
    createdAt: '2027-01-02T01:00:00.000Z',
    ...overrides,
  }
}

describe('後端模式的簽核退回、駁回通知', () => {
  // spectra-scenario: approval-backend / Returned and rejected notification text
  // spectra-scenario: approval-backend / Returned and rejected notification text / notification values
  it.each([
    [
      '退回',
      formatReturnedNotification,
      notice(),
      { title: '林雅婷 退回了你的申請「出差申請」', detail: '文件簽核｜SF-20261231-001', message: '退回意見：請補附件' },
    ],
    [
      '駁回',
      formatRejectedNotification,
      notice({ type: 'approval_rejected', data: { number: 'SF-20261231-001', comment: '預算不足' } }),
      { title: '林雅婷 駁回了你的申請「出差申請」', detail: '文件簽核｜SF-20261231-001', message: '駁回原因：預算不足' },
    ],
    [
      '沒有審核者',
      formatReturnedNotification,
      notice({ actor: null }),
      { title: '有人 退回了你的申請「出差申請」', detail: '文件簽核｜SF-20261231-001', message: '退回意見：請補附件' },
    ],
    [
      '沒有單號、意見空白',
      formatRejectedNotification,
      notice({ type: 'approval_rejected', data: { comment: '' } }),
      { title: '林雅婷 駁回了你的申請「出差申請」', detail: '文件簽核' },
    ],
  ])('%s', (_, format, input, expected) => {
    expect(format(input)).toEqual(expected)
  })

  it.each([
    ['只有空白的意見', { number: 'SF-1', comment: '   ' }],
    ['不是字串的意見', { number: 'SF-1', comment: 3 }],
  ])('%s不顯示 message', (_, data) => {
    expect(formatReturnedNotification(notice({ data }))).not.toHaveProperty('message')
  })

  it('單號不是字串或是空字串時，detail 只有「文件簽核」', () => {
    expect(formatReturnedNotification(notice({ data: { number: 12, comment: '請補附件' } })).detail).toBe('文件簽核')
    expect(formatReturnedNotification(notice({ data: { number: '', comment: '請補附件' } })).detail).toBe('文件簽核')
  })

  it('模組以 notificationTypes 註冊退回與駁回', () => {
    expect(featureModule.notificationTypes?.approval_returned).toBe(formatReturnedNotification)
    expect(featureModule.notificationTypes?.approval_rejected).toBe(formatRejectedNotification)
  })
})
