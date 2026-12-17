import type { ButtonHTMLAttributes } from 'react'

/** Design System「篩選」：高 32、左右內距 12、圓角 4、文字 700 15；選中 ink 底白字，未選白底 1px line、ink 字 */
export function FilterButton({ selected, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { selected: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={`flex h-8 items-center rounded px-3 text-[15px] leading-6 font-bold whitespace-nowrap ${selected ? 'bg-ink text-white' : 'border border-line bg-white text-ink hover:bg-paper-soft'} ${className}`}
      {...props}
    />
  )
}
