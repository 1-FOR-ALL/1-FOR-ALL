import { ChevronDown } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { FieldError } from './FieldError'

export interface SelectOption<V extends string> {
  value: V
  label: string
}

/**
 * Design System「下拉」：200×36、左右內距 12、圓角 4、文字 400 15、右側 chevron-down 16。
 * 框線：預設 line、已選擇 ink-3、錯誤 warning；停用為 paper-soft 底、ink-3 字。
 * 展開選單（畫板 2-1）：白底 1px line 圓角 4，內距 4，每項高 36、左右內距 8；目前值 teal-50 底、700 字、前面加 ✓。
 */
export function Select<V extends string>({
  label,
  value,
  options,
  onChange,
  placeholder = '請選擇',
  error,
  disabled = false,
  className = 'w-50',
  'aria-label': ariaLabel,
}: {
  label?: string
  value: V | ''
  options: SelectOption<V>[]
  onChange: (value: V) => void
  placeholder?: string
  error?: string
  disabled?: boolean
  className?: string
  'aria-label'?: string
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const id = useId()
  const current = options.find((option) => option.value === value)

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    // 用 Tab 把焦點移到元件外（例如下一個欄位）時收起選單，焦點留在使用者移到的位置；在下拉按鈕和選項之間移動時保持展開。
    // 用 focusin 而不是 blur：blur 時焦點還沒移到下一個欄位，這時移除有焦點的選項，焦點會掉到 body
    const leave = (event: FocusEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('focusin', leave)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('focusin', leave)
    }
  }, [open])

  /** 收起選單並把焦點還給下拉按鈕，避免焦點掉回頁面本體；下一次按 Tab 就能移到下一個欄位 */
  const closeAndRefocus = () => {
    setOpen(false)
    buttonRef.current?.focus()
  }

  const border = error ? 'border-warning' : current ? 'border-ink-3' : 'border-line'

  return (
    <div ref={rootRef} className={`flex flex-col gap-1 ${className}`}>
      {label && (
        <span id={`${id}-label`} className="text-[12px] leading-4 font-bold text-ink">
          {label}
        </span>
      )}
      <div className="relative">
        <button
          ref={buttonRef}
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={ariaLabel}
          aria-labelledby={label ? `${id}-label` : undefined}
          aria-invalid={error ? true : undefined}
          onClick={() => setOpen((value) => !value)}
          onKeyDown={(event) => {
            // 選單展開時 Esc 只收起選單：攔下事件，外層的對話框不會跟著關閉
            if (event.key === 'Escape' && open) {
              event.preventDefault()
              setOpen(false)
            }
          }}
          className={`flex h-9 w-full items-center justify-between rounded border bg-white px-3 text-left text-[15px] leading-6 focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:border-line disabled:bg-paper-soft disabled:text-ink-3 ${border} ${current ? 'text-ink' : 'text-ink-3'}`}
        >
          <span className="truncate">{current?.label ?? placeholder}</span>
          <ChevronDown className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        </button>
        {open && (
          <ul
            role="listbox"
            aria-labelledby={label ? `${id}-label` : undefined}
            aria-label={ariaLabel}
            className="absolute top-full z-30 mt-1 flex w-full flex-col rounded border border-line bg-white p-1 shadow-sm"
          >
            {options.map((option) => {
              const selected = option.value === value
              return (
                <li
                  key={option.value}
                  role="option"
                  aria-selected={selected}
                  tabIndex={0}
                  onClick={() => {
                    onChange(option.value)
                    closeAndRefocus()
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      onChange(option.value)
                      closeAndRefocus()
                    }
                    if (event.key === 'Escape') {
                      // 同上：只收起選單，不關閉外層的對話框
                      event.preventDefault()
                      closeAndRefocus()
                    }
                  }}
                  className={`flex h-9 cursor-pointer items-center rounded px-2 text-[15px] leading-6 text-ink hover:bg-paper-soft ${selected ? 'bg-teal-50 font-bold hover:bg-teal-50' : ''}`}
                >
                  {selected && '✓ '}
                  {option.label}
                </li>
              )
            })}
          </ul>
        )}
      </div>
      {error && <FieldError>{error}</FieldError>}
    </div>
  )
}
