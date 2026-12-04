import { X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/**
 * Design System「對話框」：預設寬 480、白底、圓角 8、內距 24、區塊間距 16；
 * 標題 700 20 加 2px ink 粗底線；按鈕列靠右、間距 8。遮罩 ink 不透明度 0.4。
 */
export function Dialog({
  title,
  children,
  actions,
  onClose,
  width = 480,
  showClose = false,
}: {
  title: string
  children?: ReactNode
  actions: ReactNode
  /** 按 Esc 時呼叫；不傳則 Esc 無作用 */
  onClose?: () => void
  width?: number
  /** 標題右側顯示 ✕（按下呼叫 onClose） */
  showClose?: boolean
}) {
  useEffect(() => {
    if (!onClose) return
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-full flex-col gap-4 overflow-y-auto rounded-lg bg-white p-6 text-ink"
        style={{ width }}
      >
        <div className="flex flex-col gap-2">
          <div className="flex items-start justify-between gap-4">
            <h2 className="text-[20px] leading-7 font-bold">{title}</h2>
            {showClose && onClose && (
              <button type="button" onClick={onClose} aria-label="關閉" className="rounded p-1 hover:bg-black/5">
                <X className="size-5" strokeWidth={1.5} aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="h-0.5 bg-ink" />
        </div>
        {children}
        <div className="flex justify-end gap-2">{actions}</div>
      </div>
    </div>,
    document.body,
  )
}
