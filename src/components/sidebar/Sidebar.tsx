import { PanelLeftClose } from 'lucide-react'
import { useEffect, useRef, type MouseEvent } from 'react'
import { ProfileArea } from './ProfileArea'
import { SidebarNav } from './SidebarNav'

/**
 * 展開狀態的側欄；收合時由 AppLayout 整個隱藏，改顯示 ExpandSidebarButton。
 * overlay（窄螢幕）：側欄浮在內容上方、不佔版面寬度，後方加遮罩；點遮罩或點任何連結都會收合。
 * 浮動模式出現時把鍵盤焦點移到「收合側欄」，接著按 Tab 才會走進選單（背景由 AppLayout 設成 inert）。
 */
export function Sidebar({ onCollapse, overlay = false }: { onCollapse: () => void; overlay?: boolean }) {
  // 點目前所在頁的連結時網址不會變，所以浮動模式下連結被點到就直接收合
  const collapseOnLinkClick = (event: MouseEvent<HTMLElement>) => {
    if (overlay && (event.target as Element).closest('a')) onCollapse()
  }

  const collapseButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (overlay) collapseButton.current?.focus()
  }, [overlay])

  return (
    <>
      {overlay && (
        <div
          data-sidebar-backdrop
          aria-hidden="true"
          onClick={onCollapse}
          className="fixed inset-x-0 top-(--bar-h,0px) bottom-0 z-40 bg-ink/40"
        />
      )}
      <aside
        onClick={collapseOnLinkClick}
        className={`flex w-sidebar shrink-0 flex-col bg-paper-soft ${
          overlay
            ? // 手機瀏覽器的網址列會佔掉高度，用 dvh 才不會把最下方的個人區切掉
              'fixed top-(--bar-h,0px) left-0 z-50 h-[calc(100dvh-var(--bar-h,0px))] shadow-xl'
            : 'sticky top-(--bar-h,0px) z-30 h-[calc(100vh-var(--bar-h,0px))]'
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-line px-6">
          <img src="/assets/brand/wordmark.svg" alt="1 FOR ALL" width={144} height={24} className="block h-auto w-36 min-w-0" />
          <button
            ref={collapseButton}
            type="button"
            onClick={onCollapse}
            aria-label="收合側欄"
            className="flex size-8 shrink-0 items-center justify-center rounded text-ink-2 hover:bg-black/5"
          >
            <PanelLeftClose size={20} aria-hidden="true" />
          </button>
        </div>

        <SidebarNav />
        <ProfileArea />
      </aside>
    </>
  )
}
