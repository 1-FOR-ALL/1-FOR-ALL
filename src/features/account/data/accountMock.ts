/**
 * 帳號資訊模組自己的 mock：共用的 User 只有 id、姓名、角色、部門，
 * 員工編號、職稱、Email、電話、到職日、密碼與登入紀錄由這裡依使用者 id 補上。後端完成後改由 API 取得。
 */

export interface AccountProfileSeed {
  employeeNo: string
  jobTitle: string
  email: string
  /** 09XX-XXX-XXX */
  phone: string
  /** YYYY-MM-DD */
  hireDate: string
  /** 上次變更密碼的時間（本地時間 ISO，不含時區） */
  passwordChangedAt: string
}

export type LoginStatus = 'success' | 'failed'

export interface LoginRecord {
  /** 本地時間 ISO，不含時區 */
  time: string
  device: string
  ip: string
  status: LoginStatus
}

/** 前端示範用的初始密碼（所有 mock 使用者相同）；只是示範資料，不是真正的安全機制 */
export const INITIAL_PASSWORD = 'Passw0rd!'

const seeds: Record<number, Omit<AccountProfileSeed, 'employeeNo' | 'passwordChangedAt'>> = {
  1: { jobTitle: '系統管理員', email: 'yating.chang@company.com', phone: '0911-000-001', hireDate: '2018-07-02' },
  2: { jobTitle: '人資經理', email: 'meiling.li@company.com', phone: '0911-000-002', hireDate: '2017-03-15' },
  3: { jobTitle: '人資專員', email: 'yijun.huang@company.com', phone: '0911-000-003', hireDate: '2022-08-01' },
  4: { jobTitle: '招募專員', email: 'chenghan.wu@company.com', phone: '0911-000-004', hireDate: '2023-02-13' },
  5: { jobTitle: '財務經理', email: 'jianhong.liu@company.com', phone: '0911-000-005', hireDate: '2016-11-01' },
  6: { jobTitle: '會計專員', email: 'peishan.tsai@company.com', phone: '0911-000-006', hireDate: '2021-05-17' },
  7: { jobTitle: '出納專員', email: 'yuhsuan.cheng@company.com', phone: '0911-000-007', hireDate: '2024-01-08' },
  8: { jobTitle: '業務經理', email: 'chihhao.chen@company.com', phone: '0911-000-008', hireDate: '2015-09-01' },
  9: { jobTitle: '業務專員', email: 'xiaoming.wang@company.com', phone: '0912-345-678', hireDate: '2021-03-01' },
  10: { jobTitle: '業務專員', email: 'kuanyu.lin@company.com', phone: '0911-000-010', hireDate: '2022-10-03' },
  11: { jobTitle: '行銷經理', email: 'shufen.yang@company.com', phone: '0911-000-011', hireDate: '2016-04-18' },
  12: { jobTitle: '行銷企劃', email: 'chiahao.hsu@company.com', phone: '0911-000-012', hireDate: '2020-06-22' },
  13: { jobTitle: '社群專員', email: 'hsinyi.hsieh@company.com', phone: '0911-000-013', hireDate: '2023-07-10' },
  14: { jobTitle: '資訊經理', email: 'chunchieh.kuo@company.com', phone: '0911-000-014', hireDate: '2014-12-01' },
  15: { jobTitle: '資深工程師', email: 'shihhan.hung@company.com', phone: '0911-000-015', hireDate: '2019-03-04' },
  16: { jobTitle: '工程師', email: 'pohan.tseng@company.com', phone: '0911-000-016', hireDate: '2023-09-11' },
}

/** 使用者 id 的 mock 個人資料；找不到時回傳空白資料，讓頁面仍可顯示 */
export function profileSeedOf(userId: number): AccountProfileSeed {
  const seed = seeds[userId]
  return {
    employeeNo: `EMP-${String(userId).padStart(6, '0')}`,
    jobTitle: seed?.jobTitle ?? '',
    email: seed?.email ?? '',
    phone: seed?.phone ?? '',
    hireDate: seed?.hireDate ?? '',
    passwordChangedAt: '2026-09-15T14:32',
  }
}

/** 登入紀錄共 9 筆，所有使用者共用（依時間舊到新排列）；畫面只顯示最新 7 筆，與設計稿相同 */
const loginRecords: LoginRecord[] = [
  { time: '2026-11-18T09:05', device: 'Windows / Chrome', ip: '10.0.12.34', status: 'success' },
  { time: '2026-11-19T08:58', device: 'Windows / Chrome', ip: '10.0.12.34', status: 'success' },
  { time: '2026-11-20T09:10', device: 'Windows / Chrome', ip: '10.0.12.34', status: 'success' },
  { time: '2026-11-21T08:49', device: 'Windows / Edge', ip: '10.0.12.51', status: 'success' },
  { time: '2026-11-22T09:03', device: 'Windows / Chrome', ip: '10.0.12.34', status: 'success' },
  { time: '2026-11-22T22:05', device: 'Unknown / Firefox', ip: '203.0.113.7', status: 'failed' },
  { time: '2026-11-23T08:57', device: 'Windows / Chrome', ip: '10.0.12.34', status: 'success' },
  { time: '2026-11-23T18:40', device: 'iPhone / Safari', ip: '10.0.12.88', status: 'success' },
  { time: '2026-11-24T09:12', device: 'Windows / Chrome', ip: '10.0.12.34', status: 'success' },
]

export function loginRecordsOf(userId: number): LoginRecord[] {
  return userId in seeds ? loginRecords : []
}

/** 依時間由新到舊，最多 limit 筆 */
export function recentLoginRecords(records: LoginRecord[], limit = 7): LoginRecord[] {
  return [...records].sort((a, b) => (a.time < b.time ? 1 : a.time > b.time ? -1 : 0)).slice(0, limit)
}
