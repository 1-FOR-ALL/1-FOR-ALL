import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BackendNotification } from '../../../app/featureModules'
import { featureModule } from '../module'
import { formatDispatchNotification, useFilesNotifications } from './notifications'

function notice(overrides: Partial<BackendNotification> = {}): BackendNotification {
  return {
    id: '3',
    type: 'file_dispatched',
    title: '報告.pdf',
    targetId: '40',
    data: { count: 1 },
    actor: { id: '14', name: '王小明', department: 'it', jobGrade: 'manager' },
    isRead: false,
    createdAt: '2027-01-02T01:00:00.000Z',
    ...overrides,
  }
}

describe('後端模式的檔案派發通知', () => {
  // spectra-scenario: file-backend / Dispatch notification text
  // spectra-scenario: file-backend / Dispatch notification text / notification values
  it.each([
    ['一個檔案', notice(), '王小明 派發了 1 個檔案給你', '報告.pdf'],
    ['多個檔案', notice({ data: { count: 3 } }), '王小明 派發了 3 個檔案給你', '報告.pdf 等 3 個檔案'],
    ['沒有派發者', notice({ actor: null }), '有人 派發了 1 個檔案給你', '報告.pdf'],
    ['缺 count', notice({ data: {} }), '王小明 派發了 1 個檔案給你', '報告.pdf'],
    ['count 為 0', notice({ data: { count: 0 } }), '王小明 派發了 1 個檔案給你', '報告.pdf'],
  ])('%s', (_, input, title, message) => {
    expect(formatDispatchNotification(input)).toEqual({ title, detail: '檔案管理｜個人檔案區', message })
  })

  it.each([
    ['小數', 2.5],
    ['負數', -2],
    ['字串', '3'],
  ])('count 是%s時當成 1', (_, count) => {
    expect(formatDispatchNotification(notice({ data: { count } })).title).toBe('王小明 派發了 1 個檔案給你')
  })

  it('模組以 notificationTypes.file_dispatched 註冊這個函式', () => {
    expect(featureModule.notificationTypes?.file_dispatched).toBe(formatDispatchNotification)
  })
})

describe('後端模式的 useFilesNotifications', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  // spectra-scenario: file-backend / Backend mode reports no module dispatch notifications
  it('後端模式回傳空清單，派發通知只由共用鈴鐺顯示一次', () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test')
    // 後端模式不呼叫任何 hook，可以直接呼叫
    expect(useFilesNotifications()).toEqual([])
  })
})
