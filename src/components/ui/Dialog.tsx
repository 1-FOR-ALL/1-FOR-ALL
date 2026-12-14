import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

const FOCUSABLE = 'input, select, textarea, button, a[href], [tabindex]:not([tabindex="-1"])'

/**
 * 對話框開啟期間的焦點：
 * - 開啟時焦點移進對話框（內容裡已有 autoFocus 的元素就保留它，否則移到第一個可操作的元素，都沒有則移到對話框本身）
 * - body 底下對話框以外的元素設為 inert，背景不能點選或用 Tab 移過去
 * - 關閉後恢復背景，焦點回到開啟前的元素
 */
function useDialogFocus(dialogRef: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null

    const overlay = [...document.body.children].find((child) => child.contains(dialog))
    const background = [...document.body.children].filter(
      (child): child is HTMLElement => child instanceof HTMLElement && child !== overlay && !child.inert,
    )
    background.forEach((element) => (element.inert = true))

    if (!dialog.contains(document.activeElement)) {
      const first = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].find((element) => !element.hasAttribute('disabled'))
      ;(first ?? dialog).focus()
    }

    return () => {
      background.forEach((element) => (element.inert = false))
      if (previous?.isConnected) previous.focus()
    }
  }, [dialogRef])
}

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

  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef)

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-6">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-full flex-col gap-4 overflow-y-auto rounded-lg bg-white p-6 text-ink outline-none"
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
