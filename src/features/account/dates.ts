/** 日期時間一律用本地時間、不含時區的 ISO 字串（YYYY-MM-DD 或 YYYY-MM-DDTHH:mm） */

interface Parts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
}

function parse(iso: string): Parts | null {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/)
  if (!match) return null
  return { year: +match[1], month: +match[2], day: +match[3], hour: +(match[4] ?? 0), minute: +(match[5] ?? 0) }
}

const pad = (value: number) => String(value).padStart(2, '0')

/** 2021 / 03 / 01 */
export function formatDate(iso: string): string {
  const parts = parse(iso)
  return parts ? `${parts.year} / ${pad(parts.month)} / ${pad(parts.day)}` : '—'
}

/** 2026 / 09 / 15 14:32 */
export function formatDateTime(iso: string): string {
  const parts = parse(iso)
  return parts ? `${formatDate(iso)} ${pad(parts.hour)}:${pad(parts.minute)}` : '—'
}

/** 2026/11/24 09:12（登入紀錄） */
export function formatCompactDateTime(iso: string): string {
  const parts = parse(iso)
  return parts ? `${parts.year}/${pad(parts.month)}/${pad(parts.day)} ${pad(parts.hour)}:${pad(parts.minute)}` : '—'
}

/** 加上日曆月；該月沒有那一天時取該月最後一天。回傳 YYYY-MM-DD */
export function addMonths(iso: string, months: number): string {
  const parts = parse(iso)
  if (!parts) return ''
  const index = parts.year * 12 + (parts.month - 1) + months
  const year = Math.floor(index / 12)
  const month = (index % 12) + 1
  const lastDay = new Date(year, month, 0).getDate()
  return `${year}-${pad(month)}-${pad(Math.min(parts.day, lastDay))}`
}

/** 密碼每 3 個月須變更：下次到期日 */
export function passwordDueDate(changedAt: string): string {
  return addMonths(changedAt, 3)
}

/** 現在時間的本地 ISO（到分鐘） */
export function nowIso(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`
}
