import { PanelLeftClose } from 'lucide-react'
import { ProfileArea } from './ProfileArea'
import { SidebarNav } from './SidebarNav'

/** 展開狀態的側欄；收合時由 AppLayout 整個隱藏，改顯示 ExpandSidebarButton */
export function Sidebar({ onCollapse }: { onCollapse: () => void }) {
  return (
    <aside className="sticky top-(--bar-h,0px) z-30 flex h-[calc(100vh-var(--bar-h,0px))] w-sidebar shrink-0 flex-col bg-paper-soft">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-line pr-2 pl-3">
        <img src="/assets/brand/logo-full-symbol-plus-15.svg" alt="1 FOR ALL" width={176} height={36} className="block h-auto w-44" />
        <button
          type="button"
          onClick={onCollapse}
          aria-label="收合側欄"
          className="flex size-8 items-center justify-center rounded text-ink-2 hover:bg-black/5"
        >
          <PanelLeftClose size={20} aria-hidden="true" />
        </button>
      </div>

      <SidebarNav />
      <ProfileArea />
    </aside>
  )
}
