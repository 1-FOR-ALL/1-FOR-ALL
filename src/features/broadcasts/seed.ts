import { YEAR_END_PARTY_AT } from '../announcements/seed'
import { recordExpired } from './status'
import type { Broadcast, EndReason } from './types'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

/** 對齊到整點，讓範例時間看起來像真的排定的時間 */
function atHour(base: number, offsetMs: number, hour: number): string {
  const date = new Date(base + offsetMs)
  date.setHours(hour, 0, 0, 0)
  return date.toISOString()
}

/** 建立者使用既有 mock 使用者中的管理員與主管：1 張雅婷、8 陳志豪、2 李美玲 */
const LIVE: Array<
  Pick<Broadcast, 'message' | 'button_text' | 'link_url' | 'created_by'> & {
    startDays: number
    endDays: number
    /** 結束時間的上限（毫秒）：算出來的結束時間超過它時，整則的時間一起往前移到剛好在這個時間結束 */
    endBy?: number
  }
> = [
  {
    message: '2027 年度尾牙報名開跑！名額有限，請儘早完成線上報名',
    button_text: '立即報名',
    link_url: 'https://forms.example.com/year-end-party-2027',
    created_by: 1,
    startDays: -3,
    endDays: 7,
    endBy: YEAR_END_PARTY_AT,
  },
  {
    message: '員工旅遊登記開放中，名額有限，額滿為止',
    button_text: '前往登記',
    link_url: 'https://forms.example.com/trip-2027',
    created_by: 8,
    startDays: -2,
    endDays: 10,
  },
  {
    message: '年底健康檢查開放預約，請於期限內完成',
    button_text: '預約健檢',
    link_url: 'https://forms.example.com/health-check',
    created_by: 2,
    startDays: -1,
    endDays: 14,
  },
]

const HISTORY_MESSAGES: Array<[string, string | null, string | null]> = [
  ['Q4 業績衝刺說明會，請業務同仁準時出席', '查看議程', 'https://intranet.example.com/q4-kickoff'],
  ['辦公室冷氣保養，當天 13:00–15:00 暫停供應', null, null],
  ['資安宣導：請於本週內完成密碼更換', '前往更換', 'https://intranet.example.com/password'],
  ['12 月份消防設備檢查，請配合清空逃生通道', null, null],
  ['新版請假流程上線，請改用線上簽核', '看說明', 'https://intranet.example.com/leave'],
  ['2027 春酒場地票選開始', '我要投票', 'https://forms.example.com/spring-party-vote'],
  ['停車場地坪整修，本週末暫停開放', null, null],
  ['員工餐廳新菜單試吃，歡迎填寫回饋', '填寫回饋', 'https://forms.example.com/canteen'],
  ['年終考核表單開放填寫', '開始填寫', 'https://intranet.example.com/review'],
  ['電梯例行保養，請改走樓梯', null, null],
  ['捐血活動 11/28 於一樓大廳', '線上預約', 'https://forms.example.com/blood'],
  ['ERP 系統週六 22:00 停機更新', null, null],
  ['新進同仁歡迎會，歡迎大家一起參加', '報名', 'https://forms.example.com/welcome'],
  ['颱風假公告：請留意人事行政總處公告', '查看公告', 'https://www.dgpa.gov.tw/'],
  ['年度教育訓練課程開放選課', '選課', 'https://intranet.example.com/training'],
  ['社團博覽會下週三中午舉行', null, null],
  ['公司網站改版上線，歡迎提供意見', '前往網站', 'https://www.example.com/'],
  ['停電通知：B1 機房設備檢修', null, null],
  ['團體保險續保資料更新', '更新資料', 'https://intranet.example.com/insurance'],
  ['讀書會本月選書公布', '看書單', 'https://intranet.example.com/books'],
]

const REASONS: EndReason[] = ['expired', 'ended_early', 'replaced']
const CREATORS = [1, 8, 2, 5]

/**
 * 以「現在」為基準產生範例資料：3 則播放中、20 則已下線（三種下線原因輪流）。
 * 每次在沒有存檔時呼叫，所以範例廣播不會因為日期過去而全部到期。
 * 例外：尾牙報名的廣播最晚播到尾牙開始；尾牙開始後才載入時，它直接是已下線（到期）。
 */
export function createSeedBroadcasts(now: Date): Broadcast[] {
  const base = now.getTime()

  const live: Broadcast[] = LIVE.map((item, index) => {
    const relativeEndAt = atHour(base, item.endDays * DAY, 18)
    // 上限套在整點換算之後：atHour 的整點是裝置當地時間，上限則是固定的時間點
    const shiftMs = item.endBy === undefined ? 0 : Math.min(0, item.endBy - Date.parse(relativeEndAt))
    const shifted = (iso: string) => (shiftMs === 0 ? iso : new Date(Date.parse(iso) + shiftMs).toISOString())
    const start_at = shifted(atHour(base, item.startDays * DAY, 9))
    return {
      id: `seed-live-${index + 1}`,
      message: item.message,
      button_text: item.button_text,
      link_url: item.link_url,
      start_at,
      end_at: shifted(relativeEndAt),
      status: 'live',
      ended_at: null,
      end_reason: null,
      created_by: item.created_by,
      created_at: start_at,
      updated_at: start_at,
    }
  })

  const history: Broadcast[] = HISTORY_MESSAGES.map(([message, button_text, link_url], index) => {
    // 越後面的資料越早結束：第 1 筆在 4 天前結束，之後每筆往前 2 天
    const endDaysAgo = 4 + index * 2
    const start_at = atHour(base, -(endDaysAgo + 7) * DAY, 9)
    const end_at = atHour(base, -endDaysAgo * DAY, 18)
    const end_reason = REASONS[index % REASONS.length]
    const ended_at = end_reason === 'expired' ? end_at : atHour(base, -(endDaysAgo + 2) * DAY, 12)
    return {
      id: `seed-history-${index + 1}`,
      message,
      button_text,
      link_url,
      start_at,
      end_at,
      status: 'ended',
      ended_at,
      end_reason,
      created_by: CREATORS[index % CREATORS.length],
      created_at: start_at,
      updated_at: ended_at,
    }
  })

  return [...recordExpired(live, now), ...history]
}
