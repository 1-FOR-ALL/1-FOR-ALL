import { PanelLeftOpen } from 'lucide-react'
import type { Ref } from 'react'

/** 側欄收合時左上角的 64×64 展開鈕 */
export function ExpandSidebarButton({ onExpand, ref }: { onExpand: () => void; ref?: Ref<HTMLButtonElement> }) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onExpand}
      aria-label="展開側欄"
      className="flex size-16 shrink-0 items-center justify-center border-b border-line bg-paper-soft text-ink-2 hover:bg-black/5"
    >
      <PanelLeftOpen size={20} aria-hidden="true" />
    </button>
  )
}
