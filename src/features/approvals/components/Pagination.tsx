import { ChevronLeft, ChevronRight } from 'lucide-react'
import { pageCount } from './paging'

/** 列表底部：左側「共 N 筆」，中間頁碼 */
export function Pagination({ total, page, onChange }: { total: number; page: number; onChange: (page: number) => void }) {
  const pages = pageCount(total)
  const buttonClass = 'flex size-10 items-center justify-center rounded border text-[15px]'

  return (
    <div className="mt-8 grid grid-cols-[1fr_auto_1fr] items-center">
      <p className="text-[15px] text-ink-2">共 {total} 筆</p>
      <nav aria-label="分頁" className="flex items-center gap-2">
        <button
          type="button"
          aria-label="上一頁"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
          className={`${buttonClass} border-line text-ink disabled:opacity-40`}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        {Array.from({ length: pages }, (_, index) => index + 1).map((number) => (
          <button
            key={number}
            type="button"
            aria-current={number === page ? 'page' : undefined}
            onClick={() => onChange(number)}
            className={`${buttonClass} font-mono ${
              number === page ? 'border-ink bg-ink text-white' : 'border-line bg-white text-ink hover:bg-paper-soft'
            }`}
          >
            {number}
          </button>
        ))}
        <button
          type="button"
          aria-label="下一頁"
          disabled={page >= pages}
          onClick={() => onChange(page + 1)}
          className={`${buttonClass} border-line text-ink disabled:opacity-40`}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </nav>
      <span />
    </div>
  )
}
