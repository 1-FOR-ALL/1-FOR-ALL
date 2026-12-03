import type { ButtonHTMLAttributes, ReactNode } from 'react'

type ButtonVariant = 'primary' | 'secondary' | 'danger'

const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'bg-ink text-white hover:bg-ink/85',
  secondary: 'border border-ink bg-white text-ink hover:bg-paper-soft',
  danger: 'bg-warning text-white hover:bg-warning-strong',
}

/** 設計稿按鈕：主要（黑底）、次要（白底黑框）、危險（紅底），高 44px、圓角 4px */
export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button
      type="button"
      className={`inline-flex h-11 items-center justify-center gap-1 rounded px-4 text-[16px] font-bold disabled:cursor-not-allowed disabled:opacity-40 ${buttonVariants[variant]} ${className}`}
      {...props}
    />
  )
}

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

/** 內容頁籤（申請內容／簽核歷程、待簽核／已簽核）：選中為粗體＋2px 黃色底線 */
export function ContentTabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div role="tablist" className="flex gap-12 border-b border-line">
      {tabs.map((tab) => {
        const selected = tab.value === value
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(tab.value)}
            className={`-mb-px border-b-2 pb-3 text-[20px] leading-7 font-bold ${
              selected ? 'border-yellow-400 text-ink' : 'border-transparent text-ink-2 hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

/** 提示列：資訊圖示＋文字（灰底） */
export function InfoNote({ children, icon }: { children: ReactNode; icon: ReactNode }) {
  return (
    <p className="flex items-center gap-3 rounded bg-paper-soft px-4 py-3 text-[15px] text-ink">
      {icon}
      <span>{children}</span>
    </p>
  )
}
