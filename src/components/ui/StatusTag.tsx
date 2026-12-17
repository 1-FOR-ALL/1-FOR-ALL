import { Check } from 'lucide-react'
import type { ReactNode } from 'react'

/** Design System「狀態標籤」類型 */
export type StatusTagType = '已完成' | '等待他人' | '需我處理' | '退回錯誤' | '暫停取消' | '範圍'

const typeClasses: Record<StatusTagType, string> = {
  已完成: 'border border-ink bg-white text-ink',
  等待他人: 'bg-teal-200 text-ink',
  需我處理: 'bg-yellow-200 text-ink',
  退回錯誤: 'bg-warning-soft text-warning-strong',
  暫停取消: 'border border-line bg-paper-soft text-ink-2',
  範圍: 'border border-line bg-white text-ink-2',
}

/** Design System「狀態標籤」：高 24、左右內距 8、圓角 4、文字 700 12；「已完成」前面有勾勾 */
export function StatusTag({ type, children }: { type: StatusTagType; children: ReactNode }) {
  return (
    <span className={`inline-flex h-6 shrink-0 items-center gap-1 rounded px-2 text-[12px] leading-4 font-bold whitespace-nowrap ${typeClasses[type]}`}>
      {type === '已完成' && <Check className="size-4" strokeWidth={1.5} aria-hidden="true" />}
      {children}
    </span>
  )
}
