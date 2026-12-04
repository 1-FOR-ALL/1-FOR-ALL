/**
 * Design System「內容頁籤」（公司共用色系）：高 36、文字 700 15；選中 ink 字＋底部 2px teal-400，未選 ink-2 字。
 * 整排下方 1px line 底線，頁籤間距 32（員工畫板 1）。
 */
export function ContentTabs<V extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: { value: V; label: string }[]
  value: V
  onChange: (value: V) => void
  label: string
}) {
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
            className={`-mb-px flex h-9 items-start border-b-2 pt-0.5 text-[15px] leading-6 font-bold whitespace-nowrap ${selected ? 'border-teal-400 text-ink' : 'border-transparent text-ink-2 hover:text-ink'}`}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}
