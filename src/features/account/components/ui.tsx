import { TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'

/** 頁面容器：內容區左右上下留白 32 */
export function Page({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-6 p-8 text-ink">
      {title && <h1 className="text-[28px] leading-9 font-black">{title}</h1>}
      {children}
    </section>
  )
}

/** 卡片：白底、line 框線、圓角 8、內距 24 */
export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-lg border border-line bg-paper p-6 ${className}`}>{children}</div>
}

/** 錯誤提示列：warning-soft 底、warning-strong 字；類型字粗體 */
export function ErrorBanner({ title, message }: { title: string; message?: string }) {
  return (
    <div
      role="alert"
      className="flex min-h-12 items-center gap-3 rounded bg-warning-soft px-4 py-3 text-[15px] leading-6 text-warning-strong"
    >
      <TriangleAlert className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      <p>
        <span className="font-bold">{title}</span>
        {message && <span className="ml-3">{message}</span>}
      </p>
    </div>
  )
}

/** 圓形頭像：有圖片顯示圖片，否則顯示姓名第一個字 */
export function Avatar({ name, src, size }: { name: string; src: string | null; size: 64 | 80 }) {
  const box = size === 64 ? 'size-16' : 'size-20'
  if (src) return <img src={src} alt={`${name}的頭像`} className={`${box} shrink-0 rounded-full object-cover`} />
  return (
    <div
      className={`${box} flex shrink-0 items-center justify-center rounded-full bg-yellow-200 text-[20px] font-bold text-ink`}
      role="img"
      aria-label={`${name}的頭像`}
    >
      {name.charAt(0)}
    </div>
  )
}
