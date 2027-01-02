/**
 * 把後端回傳的 user agent 原始字串整理成登入紀錄「裝置 / 瀏覽器」欄的文字，例如 `Windows / Chrome`，
 * 寫法與示範資料相同。只辨識常見的作業系統與瀏覽器，其他一律為 Unknown，不猜測名稱。
 */

/**
 * 依序比對，先符合的為準：iPhone、iPad 的字串含「like Mac OS X」，要在 macOS 之前；
 * Android 的字串含「Linux」，要在 Linux 之前
 */
const systems: [RegExp, string][] = [
  [/iPhone/, 'iPhone'],
  [/iPad/, 'iPad'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/CrOS/, 'ChromeOS'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/Linux/, 'Linux'],
]

/**
 * 依序比對，先符合的為準：Edge、Opera、Samsung Internet 的字串也含「Chrome/」，要在 Chrome 之前；
 * Chrome、Firefox 的字串多半也含「Safari/」，Safari 放最後
 */
const browsers: [RegExp, string][] = [
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
]

const UNKNOWN = 'Unknown'

function match(userAgent: string, rules: [RegExp, string][]): string {
  return rules.find(([pattern]) => pattern.test(userAgent))?.[1] ?? UNKNOWN
}

/** `作業系統 / 瀏覽器`；兩者都無法辨識時為 Unknown；沒有 user agent（null 或空白）時為 — */
export function deviceLabel(userAgent: string | null): string {
  const value = userAgent?.trim()
  if (!value) return '—'
  const system = match(value, systems)
  const browser = match(value, browsers)
  return system === UNKNOWN && browser === UNKNOWN ? UNKNOWN : `${system} / ${browser}`
}
