import type { BoardScope, Post, PostStatus } from './types'

/**
 * 種子資料：沿用 Penpot「留言板Wireframe」的範例文字，人名改成 src/mocks/users.ts 的 mock 使用者。
 * 時間以「現在」往前推算，讓列表看起來永遠是最近的留言。
 */

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

interface SeedReply {
  author: number
  body: string
  /** 距離現在多久之前 */
  ago: number
}

interface SeedPost {
  id: string
  scope: BoardScope
  title: string
  body: string
  author: number
  ago: number
  pinned?: boolean
  /** 預設 'normal' */
  status?: PostStatus
  /** status 為 deleted 時，刪除前的狀態 */
  deletedFrom?: 'normal' | 'archived'
  views: number
  replies?: SeedReply[]
}

// mock 使用者 id：2 李美玲（人資主管）、3 黃怡君（人資）、5 劉建宏（財務主管）、8 陳志豪（業務主管）、9 王小明（業務）、
// 10 林冠宇（業務）、11 楊淑芬（行銷主管）、12 許家豪（行銷）、14 郭俊傑（資訊主管）、15 洪詩涵（資訊）
const seedPosts: SeedPost[] = [
  {
    id: 'seed-company-year-end-party',
    scope: 'company',
    title: '2027 尾牙表演節目徵求',
    body: '今年尾牙預計 2027/01/22（五）舉行，歡迎各部門報名表演節目！\n每組表演 5～8 分鐘，報名請在本則留言回覆「部門＋節目名稱＋人數」，12/15 前截止。\n有需要音響、投影或道具的組別，也請一併註明。\n表演順序會在 12/20 前公告，彩排時間另行通知。得獎組別可獲得部門聚餐基金！',
    author: 9,
    ago: 18 * DAY,
    pinned: true,
    views: 88,
    replies: [
      { author: 10, body: '業務部報名！節目：《業務之歌》合唱，8 人，需要兩支麥克風。', ago: 18 * DAY - 34 * 60 * 1000 },
      { author: 9, body: '收到～已登記業務部，麥克風會請行政同仁準備。', ago: 18 * DAY - 52 * 60 * 1000 },
      { author: 15, body: '資訊部想表演樂團，5 人，需要音響和延長線。@王小明 可以先借會議室彩排嗎？', ago: 17 * DAY - 19 * HOUR },
      { author: 12, body: '請問可以跨部門組隊嗎？', ago: 17 * DAY - 21 * HOUR },
    ],
  },
  {
    id: 'seed-company-seating',
    scope: 'company',
    title: '辦公室座位調整意見調查',
    body: '人資部預計 12 月底調整 5F 座位配置，想先蒐集大家的意見。有靠窗、靠近茶水間或需要安靜區域等需求，歡迎直接留言。\n我們會在 12/5 前整理成草案再公告，草案公告後還有一週可以提出調整，搬遷當天也會安排專人協助打包與網路設定。',
    author: 3,
    ago: 19 * DAY,
    views: 54,
    replies: [
      { author: 14, body: '資訊部希望座位離機房近一點，方便處理設備。', ago: 19 * DAY - 2 * HOUR },
      { author: 11, body: '行銷部想要一張可以開小會的大桌子。', ago: 18 * DAY },
    ],
  },
  {
    id: 'seed-company-dinner',
    scope: 'company',
    title: '年終聚餐餐廳推薦',
    body: '各部門年終聚餐陸續開始預約了，大家有吃過推薦的餐廳嗎？希望能容納 20～30 人、有包廂，預算每人 800 元內。\n歡迎分享店名、地點和心得！如果有適合素食或不吃牛的同仁的選擇，也請一併註明，人資部會整理成清單提供給各部門參考。',
    author: 10,
    ago: 22 * DAY,
    views: 36,
    replies: [{ author: 5, body: '信義區那家台菜餐廳有 30 人包廂，素食選擇也多。', ago: 21 * DAY }],
  },
  {
    id: 'seed-company-welcome',
    scope: 'company',
    title: '新進同仁歡迎會報名',
    body: '本月共有 6 位新同仁加入，人資部將在下週五下午舉辦歡迎會，地點在 5F 交誼廳。\n想參加的同仁請在本則留言登記，方便我們準備點心與飲料。',
    author: 2,
    ago: 25 * DAY,
    views: 21,
  },
  {
    id: 'seed-sales-december-target',
    scope: 'sales',
    title: '業務部 12 月業績目標討論',
    body: '12 月是年度最後衝刺，各區請在 11/29 前回覆本月預估業績與需要支援的項目。\n北區預計主推新方案，南區以續約為主，若有大型標案請另外標註，週一主管會議會一起討論資源分配。',
    author: 8,
    ago: 12 * DAY,
    pinned: true,
    views: 42,
    replies: [
      { author: 10, body: '南區預估 320 萬，需要一位支援同仁跑續約。', ago: 12 * DAY - 3 * HOUR },
      { author: 9, body: '北區預估 410 萬，新方案簡報已準備好。', ago: 11 * DAY },
    ],
  },
  {
    id: 'seed-sales-client-visits',
    scope: 'sales',
    title: '客戶拜訪排程協調',
    body: '下週有三組客戶要來訪，會議室 A 只能借到週二、週四下午，想請大家協調一下拜訪時段。\n已經和客戶確認時間的同仁請先在下方留言登記，避免重複預約，也請記得在行事曆上建立事件。',
    author: 10,
    ago: 15 * DAY,
    views: 25,
    replies: [{ author: 8, body: '@王小明 週二下午的時段先保留給你的客戶。', ago: 15 * DAY - 4 * HOUR }],
  },
  {
    id: 'seed-sales-expo',
    scope: 'sales',
    title: 'Q1 展會攤位人力安排',
    body: '明年 2 月台北國際展會已確定參展，攤位需要每天 4 位同仁輪班（共 3 天）。\n請有意願支援的同仁留言登記可出勤的日期，新進同仁也歡迎參加，現場會有資深同事帶領並提供產品話術。',
    author: 9,
    ago: 17 * DAY,
    views: 31,
  },
  {
    id: 'seed-hr-training',
    scope: 'hr',
    title: '年度教育訓練課表確認',
    body: '明年度教育訓練課表初稿已放在共用資料夾，請大家在週五前確認負責的課程與講師。',
    author: 2,
    ago: 9 * DAY,
    views: 12,
  },
  {
    id: 'seed-finance-closing',
    scope: 'finance',
    title: '年底結帳時程提醒',
    body: '12/27 為今年最後一次請款截止日，請提醒各部門提早送單，逾期的單據將併入明年度處理。',
    author: 5,
    ago: 8 * DAY,
    views: 15,
  },
  {
    id: 'seed-marketing-campaign',
    scope: 'marketing',
    title: '春節檔期活動提案',
    body: '春節檔期活動提案請在 12/20 前上傳，週一例會一起討論預算與分工。',
    author: 11,
    ago: 7 * DAY,
    views: 18,
  },
  {
    id: 'seed-it-deploy',
    scope: 'it',
    title: '測試環境部署時段調整',
    body: '下週起測試環境的自動部署改到每天 12:30 與 18:30 兩個時段，避開上午的 QA 驗收。\n如果有緊急修正需要臨時部署，請在本則留言標註版本號與負責人，值班同仁會協助處理。',
    author: 14,
    ago: 16 * DAY,
    views: 27,
  },
  // 以下為管理員留言板範例：封存 2 則、已刪除 2 則（一般留言板看不到）
  {
    id: 'seed-company-moon-festival-bbq',
    scope: 'company',
    title: '2026 中秋烤肉活動報名',
    body: '中秋烤肉活動訂在 9/26（六）於公司頂樓舉行，請有意參加的同仁在 9/15 前留言登記人數與是否攜伴，福委會將依人數準備食材與烤具，雨天備案改為室內餐會。',
    author: 9,
    ago: 98 * DAY,
    status: 'archived',
    views: 156,
    replies: [
      { author: 3, body: '人資部 4 人參加，不攜伴。', ago: 97 * DAY },
      { author: 12, body: '行銷部 3 人＋2 位家屬。', ago: 96 * DAY },
      { author: 15, body: '資訊部 2 人參加～', ago: 95 * DAY },
    ],
  },
  {
    id: 'seed-sales-q3-review',
    scope: 'sales',
    title: 'Q3 業績檢討會議紀錄',
    body: 'Q3 整體達成率 92%，北區新客戶成長最多，南區續約率略降。會議決議 Q4 加強續約關懷，詳細數據已上傳至專案檔案區，請各區負責人於下週一前補上改善計畫。',
    author: 8,
    ago: 66 * DAY,
    status: 'archived',
    views: 38,
    replies: [{ author: 9, body: '北區改善計畫已上傳，請主管過目。', ago: 65 * DAY }],
  },
  {
    id: 'seed-company-seating-duplicate',
    scope: 'company',
    title: '（重複發文）辦公室座位調整意見調查',
    body: '人資部預計 12 月底調整 5F 座位配置，想先蒐集大家的意見。有靠窗、靠近茶水間或需要安靜區域等需求，歡迎直接留言。我們會在 12/5 前整理成草案再公告。',
    author: 3,
    ago: 19 * DAY - 10 * 60 * 1000,
    status: 'deleted',
    deletedFrom: 'normal',
    views: 3,
  },
  {
    id: 'seed-company-used-monitor',
    scope: 'company',
    title: '二手螢幕便宜賣',
    body: '家裡多一台 27 吋螢幕，八成新，有興趣的同事私訊我～（此類交易訊息不適合張貼於公司留言板，已由管理員移至已刪除區）',
    author: 10,
    ago: 28 * DAY,
    status: 'deleted',
    deletedFrom: 'normal',
    views: 19,
    replies: [
      { author: 12, body: '請問有附 HDMI 線嗎？', ago: 28 * DAY - 3 * HOUR },
      { author: 10, body: '有附，私訊你了。', ago: 28 * DAY - 4 * HOUR },
    ],
  },
]

export function createSeed(now: Date): Post[] {
  const at = (ago: number) => new Date(now.getTime() - ago).toISOString()
  return seedPosts.map((seed) => ({
    id: seed.id,
    scope: seed.scope,
    title: seed.title,
    body: seed.body,
    author_id: seed.author,
    created_at: at(seed.ago),
    updated_at: at(seed.ago),
    is_pinned: seed.pinned ?? false,
    status: seed.status ?? 'normal',
    ...(seed.deletedFrom ? { status_before_delete: seed.deletedFrom } : {}),
    view_count: seed.views,
    replies: (seed.replies ?? []).map((reply, index) => ({
      id: `${seed.id}-r${index + 1}`,
      author_id: reply.author,
      body: reply.body,
      created_at: at(reply.ago),
      deleted: false,
    })),
  }))
}
