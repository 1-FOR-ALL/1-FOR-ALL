import type { ReactNode } from 'react'

/** 廣播頁共用的頁首：h1（900 28）、說明（13 ink-2）、右側按鈕 */
export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] leading-9 font-black text-ink">{title}</h1>
        {description && <p className="text-[13px] leading-5 text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </div>
  )
}

/** Design System「區塊標題」：700 20 加 2px ink 粗底線 */
export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="flex h-9 items-start border-b-2 border-ink text-[20px] leading-7 font-bold text-ink">{children}</h2>
  )
}
