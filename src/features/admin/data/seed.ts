import { mockUsers } from '../../../mocks/users'
import type { AdminUser } from './types'

/**
 * 種子資料補上的欄位（職稱、Email、電話）。數值與帳號資訊模組的 mock 相同，
 * 但複製在本模組，避免模組之間互相依賴；後端使用者 API 上線後一起移除。
 */
const extras: Record<number, Pick<AdminUser, 'jobTitle' | 'email' | 'phone'>> = {
  1: { jobTitle: '系統管理員', email: 'yating.chang@company.com', phone: '0911-000-001' },
  2: { jobTitle: '人資經理', email: 'meiling.li@company.com', phone: '0911-000-002' },
  3: { jobTitle: '人資專員', email: 'yijun.huang@company.com', phone: '0911-000-003' },
  4: { jobTitle: '招募專員', email: 'chenghan.wu@company.com', phone: '0911-000-004' },
  5: { jobTitle: '財務經理', email: 'jianhong.liu@company.com', phone: '0911-000-005' },
  6: { jobTitle: '會計專員', email: 'peishan.tsai@company.com', phone: '0911-000-006' },
  7: { jobTitle: '出納專員', email: 'yuhsuan.cheng@company.com', phone: '0911-000-007' },
  8: { jobTitle: '業務經理', email: 'chihhao.chen@company.com', phone: '0911-000-008' },
  9: { jobTitle: '業務專員', email: 'xiaoming.wang@company.com', phone: '0912-345-678' },
  10: { jobTitle: '業務專員', email: 'kuanyu.lin@company.com', phone: '0911-000-010' },
  11: { jobTitle: '行銷經理', email: 'shufen.yang@company.com', phone: '0911-000-011' },
  12: { jobTitle: '行銷企劃', email: 'chiahao.hsu@company.com', phone: '0911-000-012' },
  13: { jobTitle: '社群專員', email: 'hsinyi.hsieh@company.com', phone: '0911-000-013' },
  14: { jobTitle: '資訊經理', email: 'chunchieh.kuo@company.com', phone: '0911-000-014' },
  15: { jobTitle: '資深工程師', email: 'shihhan.hung@company.com', phone: '0911-000-015' },
  16: { jobTitle: '工程師', email: 'pohan.tseng@company.com', phone: '0911-000-016' },
}

/** 以 mockUsers 為基礎的初始人員清單（每次呼叫回傳新陣列），全部為啟用中 */
export function seedUsers(): AdminUser[] {
  return mockUsers.map((user) => ({
    id: user.id,
    uid: `seed-${user.id}`,
    name: user.name,
    role: user.role,
    department: user.department,
    ...(extras[user.id] ?? { jobTitle: '', email: '', phone: '' }),
    status: 'active',
  }))
}
