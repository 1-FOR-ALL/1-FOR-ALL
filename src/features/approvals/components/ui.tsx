import type { ReactNode } from 'react'

/*
 * 簽核專屬的版面元件。按鈕、分頁、對話框、狀態標籤、內容頁籤用 src/components/ui/ 的共用元件。
 */

/** 頁面標題列：左側 h1，右側放操作按鈕 */
export function PageHeader({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <h1 className="text-[28px] leading-9 font-black text-ink">{title}</h1>
      {actions}
    </div>
  )
}

/** 區塊標題：h2 字級，下方 2px 黑色實線 */
export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="border-b-2 border-line-strong pb-2 text-[20px] leading-7 font-bold text-ink">{children}</h2>
}

/** 表單欄位標籤＋欄位＋錯誤訊息 */
export function Field({
  label,
  htmlFor,
  required,
  error,
  hint,
  children,
}: {
  label: string
  htmlFor?: string
  required?: boolean
  error?: string
  hint?: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={htmlFor} className="text-[12px] leading-4 font-bold text-ink">
        {label}
        {required && ' *'}
      </label>
      {children}
      {hint && <p className="text-[13px] text-ink-3">{hint}</p>}
      {error && (
        <p role="alert" className="text-[13px] text-warning">
          {error}
        </p>
      )}
    </div>
  )
}

/** 輸入框外觀（不含寬度），寬度由使用處決定 */
export const inputBaseClass =
  'rounded border border-line bg-white px-4 text-[15px] text-ink placeholder:text-ink-3 focus:border-ink focus:outline-none'

/** 表單欄位：佔滿整列 */
export const inputClass = `w-full ${inputBaseClass}`

/** 提示列：資訊圖示＋文字（灰底） */
export function InfoNote({ children, icon }: { children: ReactNode; icon: ReactNode }) {
  return (
    <p className="flex items-center gap-3 rounded bg-paper-soft px-4 py-3 text-[15px] text-ink">
      {icon}
      <span>{children}</span>
    </p>
  )
}
