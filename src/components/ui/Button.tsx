import type { ButtonHTMLAttributes } from 'react'

/** Design System「按鈕」層級 */
export type ButtonVariant = 'primary' | 'secondary' | 'text' | 'danger'

const variantClasses: Record<ButtonVariant, string> = {
  primary: 'bg-ink text-white hover:bg-ink-2',
  secondary: 'border border-ink bg-white text-ink hover:bg-paper-soft',
  text: 'text-ink hover:bg-teal-50',
  danger: 'bg-warning text-white hover:bg-warning-strong',
}

/**
 * Design System「按鈕」：高 36、左右內距 12、圓角 4、文字 700 15；
 * 停用時一律 line 底、ink-3 字；焦點時加 ink 外框。
 */
export function Button({
  variant = 'primary',
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button
      type={type}
      className={`inline-flex h-9 shrink-0 items-center justify-center gap-1 rounded px-3 text-[15px] font-bold whitespace-nowrap outline-offset-2 focus-visible:outline focus-visible:outline-ink disabled:cursor-not-allowed disabled:border-transparent disabled:bg-line disabled:text-ink-3 ${variantClasses[variant]} ${className}`}
      {...props}
    />
  )
}
