import { X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

const FOCUSABLE = 'input, select, textarea, button, a[href], [tabindex]:not([tabindex="-1"])'

/** 開啟中的對話框遮罩，依開啟順序排列；只有最後一個可以操作 */
const openOverlays: HTMLElement[] = []
/** 由對話框設為 inert 的元素（原本就是 inert 的不在這裡，關閉後也不會被解除） */
const inertedByDialogs = new Set<HTMLElement>()

/** 讓 body 底下最上層對話框以外的元素都是 inert；沒有開啟中的對話框時全部恢復 */
function syncInert() {
  inertedByDialogs.forEach((element) => (element.inert = false))
  inertedByDialogs.clear()
  const top = openOverlays.at(-1)
  if (!top) return
  for (const child of document.body.children) {
    if (child instanceof HTMLElement && child !== top && !child.inert) {
      child.inert = true
      inertedByDialogs.add(child)
    }
  }
}

/**
 * 對話框開啟期間的焦點：
 * - 開啟時焦點移進對話框（內容裡已有 autoFocus 的元素就保留它；否則依序找內容、按鈕列的第一個可操作元素，
 *   再來是標題旁的 ✕，都沒有則移到對話框本身）
 * - body 底下最上層對話框以外的元素設為 inert，背景不能點選或用 Tab 移過去；多個對話框疊開時，下層的也是 inert
 * - 關閉後恢復背景，焦點回到開啟前的元素
 */
function useDialogFocus(dialogRef: React.RefObject<HTMLDivElement | null>) {
  // 在 render 時記下開啟前的焦點：子元素的 autoFocus 在 effect 執行前就會把焦點移進對話框
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null))

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    const overlay = [...document.body.children].find(
      (child): child is HTMLElement => child instanceof HTMLElement && child.contains(dialog),
    )
    if (overlay) {
      openOverlays.push(overlay)
      syncInert()
    }

    if (!dialog.contains(document.activeElement)) {
      const focusable = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => !element.hasAttribute('disabled'))
      const first = focusable.find((element) => !element.hasAttribute('data-dialog-close')) ?? focusable[0]
      ;(first ?? dialog).focus()
    }

    return () => {
      if (overlay) {
        openOverlays.splice(openOverlays.lastIndexOf(overlay), 1)
        syncInert()
      }
      // StrictMode 開發模式會立刻重跑 effect，這時對話框還在畫面上，不要把焦點移走；
      // 焦點已在別處（例如上層還開著的對話框）時也不搶回來
      const focusLost = !document.activeElement || document.activeElement === document.body
      if (!dialog.isConnected && focusLost && opener?.isConnected) opener.focus()
    }
  }, [dialogRef, opener])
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
              <button type="button" onClick={onClose} aria-label="關閉" data-dialog-close className="rounded p-1 hover:bg-black/5">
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
