import { CircleCheck, Info } from 'lucide-react'
import type { ReactNode } from 'react'

/*
 * 檔案管理專屬的版面元件；按鈕、對話框、輸入框、分頁等用 src/components/ui/ 的共用元件。
 */

/** 頁面標題列：左側 h1，右側放操作按鈕；內容區變窄時按鈕換列 */
export function PageHeader({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <div className="flex min-h-9 flex-wrap items-center justify-between gap-4">
      <h1 className="text-[28px] leading-9 font-black text-ink">{title}</h1>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </div>
  )
}

/** 完成提示列（設計稿 5-3a、5-4、5-5a、7-2）：表格上方 44 高 */
export function DoneNotice({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="flex min-h-11 items-center gap-2 rounded bg-yellow-50 px-4 text-[15px] leading-6 text-ink">
      <CircleCheck className="size-5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      <span className="font-bold">完成</span>
      <span>{children}</span>
    </p>
  )
}

/** 說明文字：資訊圖示＋caption（例如上傳限制） */
export function InfoText({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-1 text-[13px] leading-5 text-ink-2">
      <Info className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      {children}
    </p>
  )
}

/** 停用時滑過顯示提示泡泡（設計稿 7-3「僅負責人／主管可新增」） */
export function DisabledHint({ hint, children }: { hint: string | null; children: ReactNode }) {
  if (!hint) return <>{children}</>
  return (
    <span className="group relative inline-flex" title={hint}>
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute top-full left-1/2 z-20 mt-2 hidden -translate-x-1/2 rounded bg-ink px-3 py-1.5 text-[13px] leading-5 whitespace-nowrap text-white group-hover:block"
      >
        {hint}
      </span>
    </span>
  )
}

/** 頁尾按鈕列：靠右 */
export function FooterActions({ children }: { children: ReactNode }) {
  return <div className="mt-auto flex justify-end gap-3 pt-8">{children}</div>
}
