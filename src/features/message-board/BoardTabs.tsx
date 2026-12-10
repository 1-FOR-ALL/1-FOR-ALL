import { useLocation } from 'react-router'
import { navItems } from '../../config/navItems'
import { getTabAccent, type TabAccent } from '../../lib/navigation'

/** 選中底線依色系；和共用 ContentTabs 相同，Tailwind 需要完整的 class 字串 */
const selectedBorderClasses: Record<TabAccent, string> = {
  teal: 'border-teal-400',
  yellow: 'border-yellow-400',
}

/**
 * 留言板的內容頁籤：外觀照共用 ContentTabs（class 字串直接沿用），多一個未讀紅點。
 * 共用 ContentTabs 的 label 只接受字串、不能在模組 PR 修改，等共用元件支援紅點後改回共用。
 */
export function BoardTabs<V extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: { value: V; label: string; dot?: boolean }[]
  value: V
  onChange: (value: V) => void
  label: string
}) {
  const { pathname } = useLocation()
  const selectedBorder = selectedBorderClasses[getTabAccent(navItems, pathname)]
  return (
    <div role="tablist" aria-label={label} className="flex gap-8 border-b border-line">
      {tabs.map((tab) => {
        const selected = tab.value === value
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(tab.value)}
            className={`-mb-px flex h-9 items-start gap-1.5 border-b-2 pt-0.5 text-[15px] leading-6 font-bold whitespace-nowrap ${selected ? `${selectedBorder} text-ink` : 'border-transparent text-ink-2 hover:text-ink'}`}
          >
            {tab.label}
            {tab.dot && (
              <span className="mt-1 size-1.5 shrink-0 rounded-full bg-warning">
                <span className="sr-only">有未讀留言</span>
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
