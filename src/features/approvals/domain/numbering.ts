const PREFIX = 'SF'

function dateKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}${m}${d}`
}

/**
 * 產生下一個申請編號 SF-YYYYMMDD-NNN。
 * YYYYMMDD 為送出當天的本地日期，NNN 在同一天內接續已存在的最大序號。
 */
export function nextRequestNumber(existing: readonly (string | null)[], date: Date): string {
  const dayPrefix = `${PREFIX}-${dateKey(date)}-`
  let max = 0
  for (const number of existing) {
    if (!number || !number.startsWith(dayPrefix)) continue
    const sequence = Number(number.slice(dayPrefix.length))
    if (Number.isInteger(sequence) && sequence > max) max = sequence
  }
  return `${dayPrefix}${String(max + 1).padStart(3, '0')}`
}
