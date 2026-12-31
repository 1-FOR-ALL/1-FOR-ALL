import { Search, X } from 'lucide-react'
import { useState } from 'react'
import { SEARCH_MAX } from './types'

/**
 * 標題搜尋框（畫板 2-3a）：輸入後按 Enter 才套用；套用中顯示 ✕，按下清除並回到完整列表。
 * applied 由父層保存；以 key={applied} 讓外部清除時輸入框跟著清空。
 */
export function SearchBox({
  applied,
  onApply,
  className = 'w-70',
}: {
  applied: string
  onApply: (value: string) => void
  className?: string
}) {
  const [text, setText] = useState(applied)

  return (
    <div
      className={`flex h-9 items-center gap-2 rounded border bg-white px-3 focus-within:border-ink ${applied ? 'border-ink-3' : 'border-line'} ${className}`}
    >
      <Search className="size-4 shrink-0 text-ink-3" strokeWidth={1.5} aria-hidden="true" />
      <input
        type="search"
        aria-label="搜尋公告標題"
        placeholder="搜尋公告標題"
        maxLength={SEARCH_MAX}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') onApply(text.trim().slice(0, SEARCH_MAX).trim())
        }}
        className="min-w-0 flex-1 bg-transparent text-[15px] leading-6 text-ink outline-none placeholder:text-ink-3 [&::-webkit-search-cancel-button]:hidden"
      />
      {applied && (
        <button
          type="button"
          aria-label="清除搜尋"
          onClick={() => {
            setText('')
            onApply('')
          }}
          className="rounded p-0.5 text-ink-2 hover:bg-paper-soft"
        >
          <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
