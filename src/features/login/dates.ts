/** 日期計算：一律使用本地時間 ISO 字串（不含時區），例如 2026-09-15T14:32 或 2026-12-08T10:00:30 */

const pad = (value: number) => String(value).padStart(2, '0')

export function parseLocal(iso: string): Date {
  const [datePart, timePart = '00:00'] = iso.split('T')
  const [year, month, day] = datePart.split('-').map(Number)
  const [hours = 0, minutes = 0, seconds = 0] = timePart.split(':').map(Number)
  return new Date(year, month - 1, day, hours, minutes, seconds)
}

/** 轉成本地時間 ISO；預設到分鐘，withSeconds 時到秒 */
export function toLocalIso(date: Date, withSeconds = false): string {
  const base = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
  return withSeconds ? `${base}:${pad(date.getSeconds())}` : base
}

/** 加幾個月；目標月份沒有那一天時取該月最後一天 */
export function addMonths(date: Date, months: number): Date {
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1, date.getHours(), date.getMinutes(), date.getSeconds())
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(date.getDate(), lastDay))
  return target
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000)
}

/** 密碼每 3 個月須變更 */
export const PASSWORD_VALID_MONTHS = 3

/** 下次須變更密碼的時間 */
export function passwordDueDate(changedAt: string): string {
  return toLocalIso(addMonths(parseLocal(changedAt), PASSWORD_VALID_MONTHS))
}

/** 現在時間已到或超過到期時間即為過期 */
export function isPasswordExpired(changedAt: string, now: Date): boolean {
  return now.getTime() >= parseLocal(passwordDueDate(changedAt)).getTime()
}

/** YYYY / MM / DD */
export function formatDate(iso: string): string {
  const date = parseLocal(iso)
  return `${date.getFullYear()} / ${pad(date.getMonth() + 1)} / ${pad(date.getDate())}`
}
