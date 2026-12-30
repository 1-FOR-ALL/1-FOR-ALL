/**
 * 後端的欄位上限（後端 src/routes/files.ts 的 fileName、documentDate、version、documentSchema.body）。
 * 兩種模式都先在前端檢查，避免送出後才收到後端的英文驗證訊息。
 */

/** 名稱（檔案、資料夾、文件主題）最多字數 */
export const NAME_MAX = 100
/** 文件內文最多字數 */
export const DOC_BODY_MAX = 20_000
/** 可選的日期範圍 */
export const DATE_MIN = '1900-01-01'
export const DATE_MAX = '2100-12-31'

export const NAME_TOO_LONG = `名稱最多 ${NAME_MAX} 字`
export const DOC_BODY_TOO_LONG = `內文最多 ${DOC_BODY_MAX.toLocaleString('en-US')} 字`
export const DATE_OUT_OF_RANGE = '日期需介於 1900-01-01 到 2100-12-31'

export const nameTooLong = (name: string) => name.trim().length > NAME_MAX
/** 有填日期時才檢查範圍（必填另外檢查）；日期字串為 YYYY-MM-DD，可直接比較 */
export const dateOutOfRange = (date: string) => date !== '' && (date < DATE_MIN || date > DATE_MAX)
