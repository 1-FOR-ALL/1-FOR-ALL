import { useLocation } from 'react-router'
import { navItems } from '../../config/navItems'
import { getTabAccent, type TabAccent } from '../../lib/navigation'

/** 選中底線依色系；Tailwind 需要完整的 class 字串，不能用字串拼接 */
const selectedBorderClasses: Record<TabAccent, string> = {
  teal: 'border-teal-400',
  yellow: 'border-yellow-400',
}

/**
 * Design System「內容頁籤」：高 36、文字 700 15；選中 ink 字＋底部 2px 色系底線，未選 ink-2 字。
 * 整排下方 1px line 底線，頁籤間距 32（員工畫板 1）。
 * 底線色系預設依目前網址所屬的側欄群組自動決定（個人作業 yellow-400，其他 teal-400），
 * 模組不必設定；特殊情況可傳 accent 指定。需在 React Router 內渲染。
 */
export function ContentTabs<V extends string>({
  tabs,
  value,
  onChange,
  label,
  accent,
}: {
  tabs: { value: V; label: string }[]
  value: V
  onChange: (value: V) => void
  label: string
  accent?: TabAccent
}) {
  const { pathname } = useLocation()
  const selectedBorder = selectedBorderClasses[accent ?? getTabAccent(navItems, pathname)]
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
            className={`-mb-px flex h-9 items-start border-b-2 pt-0.5 text-[15px] leading-6 font-bold whitespace-nowrap ${selected ? `${selectedBorder} text-ink` : 'border-transparent text-ink-2 hover:text-ink'}`}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}
