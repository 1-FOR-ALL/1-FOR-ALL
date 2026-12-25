import type { Department } from '../../types'
import { getAnnouncementStatus } from './logic'
import type { Announcement } from './types'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

export const YEAR_END_PARTY_ANNOUNCEMENT_ID = 'seed-a1'

/** 尾牙開始時間：台北時間 2027/01/22（五）18:00，不隨裝置時區改變。尾牙的公告、廣播最晚到這個時間，之後不再招募 */
export const YEAR_END_PARTY_AT = Date.parse('2027-01-22T18:00:00+08:00')

/** 以「現在」為基準，往前或往後 days 天，對齊到指定整點 */
function atHour(base: number, days: number, hour: number, minute = 0): string {
  const date = new Date(base + days * DAY)
  date.setHours(hour, minute, 0, 0)
  return date.toISOString()
}

interface SeedItem {
  title: string
  dept: Department | null
  by: number
  publishDays: number
  expireDays: number
  pinned?: boolean
  content?: string
  /** 下架時間的上限（毫秒）：算出來的下架時間超過它時，整則的時間一起往前移到剛好在這個時間下架 */
  expireBy?: number
}

const PARTY_CONTENT = `各位同仁好：

2027 年度尾牙將於 2027/01/22（五）晚上 6 點在台北國際會議中心舉行，
請儘早完成線上報名，額滿為止。

人資部 敬上`

/**
 * 建立者：1 張雅婷（管理員）、2 李美玲（人資）、5 劉建宏（財務）、8 陳志豪（業務）、14 郭俊傑（資訊）。
 * 11 楊淑芬（行銷主管）刻意沒有任何公告，用來測試主管的空狀態。
 * 陳志豪：已發布全公司 2、已發布業務部 2、排程中 1、已下架 5。
 */
const ACTIVE: SeedItem[] = [
  {
    title: '2027 年度尾牙報名開跑',
    dept: null,
    by: 1,
    publishDays: -13,
    expireDays: 17,
    pinned: true,
    content: PARTY_CONTENT,
    expireBy: YEAR_END_PARTY_AT,
  },
  {
    title: '年底健康檢查時程',
    dept: null,
    by: 2,
    publishDays: -15,
    expireDays: 12,
  },
  {
    title: '業務部 12 月業績目標',
    dept: 'sales',
    by: 8,
    publishDays: -8,
    expireDays: 28,
  },
  {
    title: 'Q4 全公司業績衝刺說明',
    dept: null,
    by: 8,
    publishDays: -7,
    expireDays: 28,
  },
  {
    title: '新版請假流程上線',
    dept: null,
    by: 2,
    publishDays: -6,
    expireDays: 40,
  },
  {
    title: '資安宣導：密碼定期更換',
    dept: null,
    by: 14,
    publishDays: -5,
    expireDays: 25,
  },
  {
    title: '辦公室冷氣保養通知',
    dept: null,
    by: 8,
    publishDays: -4,
    expireDays: 3,
  },
  {
    title: '12 月份消防設備檢查',
    dept: null,
    by: 1,
    publishDays: -3,
    expireDays: 10,
  },
  {
    title: '業務部客戶拜訪排程調整',
    dept: 'sales',
    by: 8,
    publishDays: -2,
    expireDays: 20,
  },
  {
    title: '財務部年終結帳提醒',
    dept: 'finance',
    by: 5,
    publishDays: -9,
    expireDays: 18,
  },
  {
    title: '人資部新人報到流程更新',
    dept: 'hr',
    by: 2,
    publishDays: -10,
    expireDays: 30,
  },
  {
    title: '行銷部品牌識別手冊更新',
    dept: 'marketing',
    by: 1,
    publishDays: -6,
    expireDays: 22,
  },
  {
    title: '資訊部 VPN 連線設定說明',
    dept: 'it',
    by: 14,
    publishDays: -4,
    expireDays: 35,
  },
  {
    title: '員工健康講座報名',
    dept: null,
    by: 2,
    publishDays: -1,
    expireDays: 7,
  },
  // 排程中
  {
    title: '系統維護停機通知',
    dept: null,
    by: 1,
    publishDays: 2,
    expireDays: 3,
    pinned: true,
  },
  {
    title: '業務部尾牙分組',
    dept: 'sales',
    by: 8,
    publishDays: 3,
    expireDays: 20,
  },
  {
    title: '2027 春酒場地票選',
    dept: null,
    by: 2,
    publishDays: 5,
    expireDays: 20,
  },
  {
    title: '財務部報帳系統切換說明',
    dept: 'finance',
    by: 5,
    publishDays: 4,
    expireDays: 30,
  },
]

const EXPIRED: SeedItem[] = [
  {
    title: '業務部 Q3 業績表揚',
    dept: 'sales',
    by: 8,
    publishDays: -63,
    expireDays: -33,
  },
  {
    title: '10 月份消防演練通知',
    dept: null,
    by: 1,
    publishDays: -59,
    expireDays: -48,
  },
  {
    title: '人資部 Q3 季會簡報',
    dept: 'hr',
    by: 2,
    publishDays: -73,
    expireDays: -53,
  },
  {
    title: '颱風停班停課公告',
    dept: null,
    by: 1,
    publishDays: -66,
    expireDays: -64,
  },
  {
    title: '國慶連假值班表',
    dept: 'it',
    by: 14,
    publishDays: -72,
    expireDays: -69,
  },
  {
    title: '萬聖節變裝活動投票',
    dept: null,
    by: 8,
    publishDays: -40,
    expireDays: -33,
  },
  {
    title: '財務部 Q3 報帳截止',
    dept: 'finance',
    by: 5,
    publishDays: -45,
    expireDays: -35,
  },
  {
    title: '業務部 10 月客戶拜訪名單',
    dept: 'sales',
    by: 8,
    publishDays: -50,
    expireDays: -30,
  },
  {
    title: '中秋節禮盒領取',
    dept: null,
    by: 2,
    publishDays: -80,
    expireDays: -75,
  },
  {
    title: '辦公室搬遷說明會',
    dept: null,
    by: 1,
    publishDays: -30,
    expireDays: -20,
  },
  {
    title: '資訊部郵件系統升級',
    dept: 'it',
    by: 14,
    publishDays: -28,
    expireDays: -18,
  },
  {
    title: '行銷部新品發表會分工',
    dept: 'marketing',
    by: 1,
    publishDays: -25,
    expireDays: -15,
  },
  {
    title: '全公司健康操活動',
    dept: null,
    by: 2,
    publishDays: -22,
    expireDays: -12,
  },
  {
    title: '業務部年度目標說明',
    dept: 'sales',
    by: 8,
    publishDays: -20,
    expireDays: -10,
  },
  {
    title: '財務部發票規範更新',
    dept: 'finance',
    by: 5,
    publishDays: -18,
    expireDays: -8,
  },
  {
    title: '員工旅遊意見調查',
    dept: null,
    by: 8,
    publishDays: -15,
    expireDays: -6,
  },
  {
    title: '人資部教育訓練報名',
    dept: 'hr',
    by: 2,
    publishDays: -14,
    expireDays: -5,
  },
  {
    title: '停車位抽籤結果公告',
    dept: null,
    by: 1,
    publishDays: -12,
    expireDays: -4,
  },
  {
    title: '資訊部筆電汰換登記',
    dept: 'it',
    by: 14,
    publishDays: -10,
    expireDays: -2,
  },
  {
    title: '年終考核作業說明',
    dept: null,
    by: 5,
    publishDays: -9,
    expireDays: -1,
  },
]

function defaultContent(title: string): string {
  return `各位同仁好：

${title}，詳細內容請見本公告。
如有任何問題，請洽發布單位。

敬上`
}

/**
 * 以「現在」為基準產生種子資料：18 則未下架（14 已發布、4 排程中、2 置頂）、20 則已下架。
 * 每次在沒有存檔時呼叫，所以範例公告不會因為日期過去而全部下架。
 * 例外：尾牙公告寫了固定的活動日，最晚在尾牙開始時下架；尾牙開始後才載入時，它直接是已下架。
 */
export function createSeedAnnouncements(now: Date): Announcement[] {
  const base = now.getTime()
  const build = (item: SeedItem, id: string): Announcement => {
    const relativeExpireAt = atHour(base, item.expireDays, 18)
    // 上限套在整點換算之後：atHour 的整點是裝置當地時間，上限則是固定的時間點
    const shiftMs = item.expireBy === undefined ? 0 : Math.min(0, item.expireBy - Date.parse(relativeExpireAt))
    const shifted = (iso: string) => (shiftMs === 0 ? iso : new Date(Date.parse(iso) + shiftMs).toISOString())
    const publish_at = shifted(atHour(base, item.publishDays, 9))
    const expire_at = shifted(relativeExpireAt)
    const created_at = shifted(atHour(base, item.publishDays - 2, 14, 32))
    const draft = { publish_at, expire_at }
    return {
      id,
      title: item.title,
      content: item.content ?? defaultContent(item.title),
      scope: item.dept ? 'department' : 'company',
      department_id: item.dept,
      publish_at,
      expire_at,
      status: getAnnouncementStatus(draft, now),
      is_pinned: item.pinned ?? false,
      created_by: item.by,
      created_at,
      updated_at: shifted(atHour(base, item.publishDays - 1, 10, 5)),
    }
  }
  return [
    ...ACTIVE.map((item, index) => build(item, index === 0 ? YEAR_END_PARTY_ANNOUNCEMENT_ID : `seed-a${index + 1}`)),
    ...EXPIRED.map((item, index) => build(item, `seed-h${index + 1}`)),
  ]
}
