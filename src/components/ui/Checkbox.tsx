import type { InputHTMLAttributes, ReactNode } from 'react'

/** 核取方塊：Design System 沒有此元件，設計稿以「☑ 文字」400 15 呈現（畫板 3 置頂勾選）；用原生 checkbox、ink 色 */
export function Checkbox({ children, className = '', ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { children: ReactNode }) {
  return (
    <label className={`flex w-fit cursor-pointer items-center gap-2 text-[15px] leading-6 text-ink has-disabled:cursor-not-allowed has-disabled:text-ink-3 ${className}`}>
      <input type="checkbox" className="size-4 accent-ink" {...props} />
      {children}
    </label>
  )
}
