import { TriangleAlert } from 'lucide-react'
import { useId, type InputHTMLAttributes, type ReactNode } from 'react'

/**
 * Design System「輸入框」：欄位標題 700 12、欄位高 36、左右內距 12、圓角 4、文字 400 15。
 * 框線：預設 line、已填寫 ink-3、焦點 ink、錯誤 warning；停用為 paper-soft 底、ink-3 字。
 * 錯誤訊息顯示在欄位下方（alert-triangle 圖示＋紅字 13）。
 */
export function TextField({
  label,
  error,
  hint,
  counter,
  counterOver = false,
  className = '',
  inputClassName = '',
  ...inputProps
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'className'> & {
  label?: ReactNode
  error?: string
  hint?: ReactNode
  /** 欄位內右側的字數，例如「19 / 50」 */
  counter?: string
  counterOver?: boolean
  className?: string
  inputClassName?: string
}) {
  const id = useId()
  const filled = inputProps.value !== undefined && inputProps.value !== ''
  const border = error ? 'border-warning' : filled ? 'border-ink-3' : 'border-line'

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      {label && (
        <label htmlFor={id} className="text-[12px] leading-4 font-bold text-ink">
          {label}
        </label>
      )}
      <div
        className={`flex h-9 items-center gap-3 rounded border bg-white px-3 focus-within:border-ink has-disabled:border-line has-disabled:bg-paper-soft ${border}`}
      >
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          className={`min-w-0 flex-1 bg-transparent text-[15px] leading-6 text-ink outline-none placeholder:text-ink-3 disabled:text-ink-3 ${inputClassName}`}
          {...inputProps}
        />
        {counter && (
          <span className={`shrink-0 text-[13px] leading-5 ${counterOver ? 'text-warning' : 'text-ink-2'}`}>{counter}</span>
        )}
      </div>
      {error ? (
        <p className="flex items-center gap-1 text-[13px] leading-5 text-warning" role="alert">
          <TriangleAlert className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          {error}
        </p>
      ) : (
        hint && <p className="text-[13px] leading-5 text-ink-2">{hint}</p>
      )}
    </div>
  )
}
