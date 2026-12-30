import type { Broadcast } from './types'

/** 表單的值；start_at、end_at 為 <input type="datetime-local"> 的 YYYY-MM-DDTHH:mm 字串 */
export interface BroadcastFormValues {
  message: string
  button_text: string
  link_url: string
  start_mode: 'now' | 'scheduled'
  start_at: string
  end_at: string
}

export type BroadcastFormField = 'message' | 'button_text' | 'link_url' | 'start_at' | 'end_at'
export type BroadcastFormErrors = Partial<Record<BroadcastFormField, string>>

export interface ValidateOptions {
  /**
   * 拿來和表單時間比較的現在時間。示範模式給這台電腦的時間。
   * 後端模式給 null：前端拿不到後端的時間，這台電腦的時間不準時會把合法的時間擋下，所以所有「是否早於現在」的判斷
   * （開始時間已過、結束時間已過、立即上線時以現在為起點的起訖順序與期間上限）都交給後端，
   * 這裡只檢查必填、格式，以及開始時間確定時的起訖順序與期間上限。
   */
  now: Date | null
  mode: 'create' | 'edit' | 'republish'
  /** 編輯時的原始廣播；播放中的廣播開始時間鎖定，不檢查開始時間 */
  original?: Broadcast
  /** 編輯時原始廣播是否為播放中 */
  originalIsLive?: boolean
}

export const MESSAGE_MAX = 50
export const BUTTON_TEXT_MAX = 8
export const MAX_DURATION_DAYS = 30
const DAY = 24 * 60 * 60 * 1000

/** 以字元（Unicode code point）計算字數，emoji 等也算 1 字 */
export function countChars(value: string): number {
  return [...value].length
}

function isHttpsUrl(value: string): boolean {
  if (!value.startsWith('https://')) return false
  try {
    new URL(value)
    return true
  } catch {
    return false
  }
}

/** 解析 datetime-local 字串（視為使用者電腦的當地時間）；空字串或格式錯誤回傳 null */
export function parseLocalDateTime(value: string): Date | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/**
 * 送出時的欄位檢查，回傳各欄位的錯誤訊息；沒有錯誤時回傳空物件。
 * 規則見 design「欄位檢查集中在一個純函式」。
 */
export function validateBroadcastForm(form: BroadcastFormValues, options: ValidateOptions): BroadcastFormErrors {
  const { now, original, originalIsLive } = options
  const errors: BroadcastFormErrors = {}

  const message = form.message.trim()
  if (!message) errors.message = '請輸入廣播文字'
  else if (countChars(message) > MESSAGE_MAX) errors.message = `廣播文字最多 ${MESSAGE_MAX} 字`

  const buttonText = form.button_text.trim()
  const linkUrl = form.link_url.trim()
  if (countChars(buttonText) > BUTTON_TEXT_MAX) errors.button_text = `按鈕文字最多 ${BUTTON_TEXT_MAX} 字`
  else if (!buttonText && linkUrl) errors.button_text = '請輸入按鈕文字'

  if (buttonText && !linkUrl) errors.link_url = '請輸入跳轉連結'
  else if (linkUrl && !isHttpsUrl(linkUrl)) errors.link_url = '連結需以 https:// 開頭'

  // 決定實際的開始時間：播放中的廣播鎖定原開始時間；立即上線為現在（now 為 null 時不知道，由後端判斷）；排程為欄位值
  let start: Date | null
  const startLocked = options.mode === 'edit' && originalIsLive && original
  if (startLocked) {
    start = new Date(original.start_at)
  } else if (form.start_mode === 'now') {
    start = now
  } else {
    start = parseLocalDateTime(form.start_at)
    if (!start) errors.start_at = '請選擇開始時間'
    else if (now && start.getTime() < now.getTime()) errors.start_at = '開始時間不可早於現在'
  }

  const end = parseLocalDateTime(form.end_at)
  if (!end) errors.end_at = '請選擇結束時間'
  else if (startLocked && now && end.getTime() <= now.getTime()) {
    // 播放中的廣播開始時間已過，結束時間必須晚於現在，否則儲存後會立即下線
    errors.end_at = '結束時間需晚於現在'
  } else if (start && !errors.start_at) {
    if (end.getTime() <= start.getTime()) errors.end_at = '結束時間需晚於開始時間'
    else if (end.getTime() - start.getTime() > MAX_DURATION_DAYS * DAY) {
      errors.end_at = `結束時間最多為開始後 ${MAX_DURATION_DAYS} 天`
    }
  }

  return errors
}
