import { mockUsers } from '../../../mocks/users'
import { addMonths, toLocalIso } from '../dates'

/**
 * 登入模組自己的 mock：共用的 User 只有 id、姓名、角色、部門，
 * 帳號名稱、Email、初始密碼與上次變更時間由這裡依使用者 id 補上。後端完成後改由 API 取得。
 */

/** 前端示範用的初始密碼（所有 mock 使用者相同）；只是示範資料，不是真正的安全機制 */
export const INITIAL_PASSWORD = 'Passw0rd!'

/**
 * 在這個瀏覽器從未變更過密碼時，上次變更時間是「現在往前幾個月」：
 * 一般帳號 1 個月（永遠不會過期），user016 4 個月（永遠已過期，用來示範強制變更密碼）。
 * 用相對時間，示範資料與測試才不會在某天集體過期。
 */
const DEFAULT_CHANGED_MONTHS_AGO = 1
const changedMonthsAgoOverrides: Record<number, number> = { 16: 4 }

/** 與帳號資訊模組的 mock 相同 */
const emails: Record<number, string> = {
  1: 'yating.chang@company.com',
  2: 'meiling.li@company.com',
  3: 'yijun.huang@company.com',
  4: 'chenghan.wu@company.com',
  5: 'jianhong.liu@company.com',
  6: 'peishan.tsai@company.com',
  7: 'yuhsuan.cheng@company.com',
  8: 'chihhao.chen@company.com',
  9: 'xiaoming.wang@company.com',
  10: 'kuanyu.lin@company.com',
  11: 'shufen.yang@company.com',
  12: 'chiahao.hsu@company.com',
  13: 'hsinyi.hsieh@company.com',
  14: 'chunchieh.kuo@company.com',
  15: 'shihhan.hung@company.com',
  16: 'pohan.tseng@company.com',
}

/** 帳號名稱：user＋三位數 id，例如 9 → user009 */
export function usernameOf(userId: number): string {
  return `user${String(userId).padStart(3, '0')}`
}

/** 比對時去掉前後空白、不分大小寫 */
export function normalizeUsername(input: string): string {
  return input.trim().toLowerCase()
}

/** 帳號名稱對應的使用者 id；不存在時回傳 null */
export function userIdOfUsername(input: string): number | null {
  const match = /^user(\d{3})$/.exec(normalizeUsername(input))
  if (!match) return null
  const userId = Number(match[1])
  return mockUsers.some((user) => user.id === userId) ? userId : null
}

export function nameOf(userId: number): string {
  return mockUsers.find((user) => user.id === userId)?.name ?? ''
}

export function emailOf(userId: number): string {
  return emails[userId] ?? ''
}

/** Email 對應的使用者 id（不分大小寫）；未綁定時回傳 null */
export function userIdOfEmail(input: string): number | null {
  const email = input.trim().toLowerCase()
  const found = Object.entries(emails).find(([, value]) => value.toLowerCase() === email)
  return found ? Number(found[0]) : null
}

/** 從未變更過密碼時的上次變更時間（依傳入的現在時間計算；月底夾到當月最後一天） */
export function defaultPasswordChangedAt(userId: number, now: Date): string {
  return toLocalIso(addMonths(now, -(changedMonthsAgoOverrides[userId] ?? DEFAULT_CHANGED_MONTHS_AGO)))
}
