import { useEffect, useId, useRef, type ReactNode } from 'react'
import { useIsActiveTab } from '../../../lib/activeTab'

/**
 * 對話框：白底、圓角 8px、寬 560px，標題下 2px 黑線；遮罩為 ink 40%。
 * 按 Esc 或點遮罩會呼叫 onClose（未提供 onClose 時不可關閉，例如結果確認框）。
 * 開啟時把焦點移進對話框，避免鍵盤再次觸發背後頁面的按鈕（例如重複送出）。
 */
export function Dialog({
  title,
  children,
  footer,
  onClose,
}: {
  title: string
  children: ReactNode
  footer: ReactNode
  onClose?: () => void
}) {
  const titleId = useId()
  const isActiveTab = useIsActiveTab()
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    dialogRef.current?.focus()
  }, [])

  useEffect(() => {
    // 背景頁籤的對話框不回應 Esc
    if (!onClose || !isActiveTab) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, isActiveTab])

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/40 p-4" onClick={onClose}>
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-[560px] max-w-full rounded-lg bg-paper p-6 focus:outline-none"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id={titleId} className="border-b-2 border-line-strong pb-3 text-[20px] leading-7 font-bold text-ink">
          {title}
        </h2>
        <div className="mt-5 flex flex-col gap-4 text-[15px] leading-6 text-ink">{children}</div>
        <div className="mt-6 flex justify-end gap-2">{footer}</div>
      </div>
    </div>
  )
}
