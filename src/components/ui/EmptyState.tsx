import { Inbox, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/**
 * Design System「空狀態」：上下內距 32、間距 8、置中；56 圓形 paper-soft 底＋24 圖示（ink-3）；
 * 標題 700 16；說明 400 13 ink-2；下方可放按鈕。
 */
export function EmptyState({
  title,
  description,
  action,
  icon: Icon = Inbox,
}: {
  title: string
  description?: string
  action?: ReactNode
  icon?: LucideIcon
}) {
  return (
    <div className="mx-auto mt-16 flex w-[560px] max-w-full flex-col items-center gap-2 py-8 text-center">
      <span className="mb-1 flex size-14 items-center justify-center rounded-full bg-paper-soft">
        <Icon className="size-6 text-ink-3" strokeWidth={1.5} aria-hidden="true" />
      </span>
      <p className="text-[16px] leading-6 font-bold text-ink">{title}</p>
      {description && <p className="text-[13px] leading-5 text-ink-2">{description}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  )
}
