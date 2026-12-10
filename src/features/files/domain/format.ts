import type { FileItem } from './types'

const KB = 1024
const MB = 1024 * 1024

/** 檔案大小：未滿 1 MB 顯示整數 KB，其餘顯示一位小數 MB（1 KB = 1024 bytes） */
export function formatSize(bytes: number): string {
  if (bytes < MB) return `${Math.max(1, Math.round(bytes / KB))} KB`
  return `${(bytes / MB).toFixed(1)} MB`
}

/** 錯誤訊息用的簡短大小：128MB、50MB（無空格、整數 MB） */
export function formatSizeCompact(bytes: number): string {
  return bytes < MB ? `${Math.max(1, Math.round(bytes / KB))}KB` : `${Math.round(bytes / MB)}MB`
}

/** YYYY-MM-DD → YYYY/MM/DD */
export function formatDate(date: string): string {
  return date.replaceAll('-', '/')
}

/** YYYY-MM-DD → MM/DD */
export function formatMonthDay(date: string): string {
  return date.slice(5).replace('-', '/')
}

/** 今天的 YYYY-MM-DD（本地時區） */
export function today(now: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** 完整檔名：名稱＋副檔名 */
export function fullName(item: Pick<FileItem, 'name' | 'ext'>): string {
  return item.name + item.ext
}

/** 拆開檔名與副檔名：'報告.v2.pdf' → { name: '報告.v2', ext: '.pdf' }；沒有副檔名時 ext 為 '' */
export function splitFileName(fileName: string): { name: string; ext: string } {
  const dot = fileName.lastIndexOf('.')
  if (dot <= 0) return { name: fileName, ext: '' }
  return { name: fileName.slice(0, dot), ext: fileName.slice(dot) }
}

/** 比較名稱時忽略前後空白與大小寫 */
export function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}
