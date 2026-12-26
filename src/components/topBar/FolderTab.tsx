import { X } from 'lucide-react'
import type { TabAccent } from '../../lib/navigation'

/** 選中頁籤頂端色條：寫成完整 class 字串，Tailwind 才掃得到。 */
const ACCENT_BORDER: Record<TabAccent, string> = {
  teal: 'border-t-teal-400',
  yellow: 'border-t-yellow-400',
}

/**
 * Design System「資料夾頁籤」：
 * 選中＝高 42、白底、左右 1px line、頂端 2px 色條（accent：teal-400 公司共用／yellow-400 個人作業，
 *   由 TopBar 依側欄群組決定）、文字 700 16 ink；
 * 未選＝高 40、paper-soft 底、1px line 框、文字 400 15 ink-2。
 * 頁籤不會被擠窄，但最寬只到頁籤列的可視寬度；標題放不下時以省略號截斷（完整標題仍在 DOM 與 title 裡），關閉鈕維持完整大小。
 */
export function FolderTab({
  label,
  selected,
  onSelect,
  onClose,
  accent = 'teal',
}: {
  label: string
  selected: boolean
  onSelect?: () => void
  onClose?: () => void
  accent?: TabAccent
}) {
  const base = 'relative -mb-px flex max-w-full shrink-0 items-center gap-2 px-4'
  const look = selected
    ? `h-[42px] border-x border-t-2 border-x-line ${ACCENT_BORDER[accent]} bg-white text-[16px] font-bold text-ink`
    : 'h-10 border border-line bg-paper-soft text-[15px] text-ink-2 hover:text-ink'

  return (
    <div className={`${base} ${look}`} role="tab" aria-selected={selected}>
      {onSelect ? (
        <button
          type="button"
          onClick={onSelect}
          title={label}
          className="min-w-0 truncate outline-none after:absolute after:inset-0 focus-visible:after:outline focus-visible:after:-outline-offset-2 focus-visible:after:outline-ink"
        >
          {label}
        </button>
      ) : (
        <span className="min-w-0 truncate" title={label}>
          {label}
        </span>
      )}
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label={`關閉「${label}」`}
          className="relative z-10 -mr-1 shrink-0 rounded p-0.5 hover:bg-black/5"
        >
          <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
