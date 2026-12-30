import { useId, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { FieldError } from './FieldError'

/**
 * 多行輸入框（畫板 3「內文框」）：白底、圓角 4、內距 12、文字 400 15、行高 1.6。
 * 框線與「輸入框」相同：預設 line、已填寫 ink-3、焦點 ink、錯誤 warning；停用 paper-soft 底。
 */
export function TextArea({
  label,
  error,
  counter,
  counterOver = false,
  className = '',
  ...props
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'> & {
  label?: ReactNode
  error?: string
  counter?: string
  /** 字數超過上限時，以 warning 色顯示計數（預設不改變原有樣式）。 */
  counterOver?: boolean
  className?: string
}) {
  const id = useId()
  const filled = props.value !== undefined && props.value !== ''
  const border = error ? 'border-warning' : filled ? 'border-ink-3' : 'border-line'

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      {label && (
        <label htmlFor={id} className="text-[12px] leading-4 font-bold text-ink">
          {label}
        </label>
      )}
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        className={`h-80 resize-y rounded border bg-white p-3 text-[15px] leading-6 text-ink outline-none placeholder:text-ink-3 focus:border-ink disabled:bg-paper-soft disabled:text-ink-3 ${border}`}
        {...props}
      />
      <div className="flex justify-between gap-4">
        {error ? <FieldError>{error}</FieldError> : <span />}
        {counter && <span className={`shrink-0 text-[13px] leading-5 ${counterOver ? 'text-warning' : 'text-ink-2'}`}>{counter}</span>}
      </div>
    </div>
  )
}
