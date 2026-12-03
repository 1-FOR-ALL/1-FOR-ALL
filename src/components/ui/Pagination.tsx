import { ChevronLeft, ChevronRight } from 'lucide-react'

/** Design System「分頁」：32×32、圓角 4；頁碼白底 1px line，目前頁 ink 底白字；數字 mono 500 13 */
export function Pagination({ page, pageCount, onChange }: { page: number; pageCount: number; onChange: (page: number) => void }) {
  if (pageCount <= 1) return null
  const box = 'flex size-8 items-center justify-center rounded font-mono text-[13px] font-medium'
  const idle = 'border border-line bg-white text-ink hover:bg-paper-soft disabled:cursor-not-allowed disabled:text-ink-3 disabled:hover:bg-white'

  return (
    <nav className="flex gap-2" aria-label="分頁">
      <button type="button" className={`${box} ${idle}`} disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="上一頁">
        <ChevronLeft className="size-4" strokeWidth={1.5} aria-hidden="true" />
      </button>
      {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => (
        <button
          key={number}
          type="button"
          onClick={() => onChange(number)}
          aria-current={number === page ? 'page' : undefined}
          className={`${box} ${number === page ? 'bg-ink text-white' : idle}`}
        >
          {number}
        </button>
      ))}
      <button type="button" className={`${box} ${idle}`} disabled={page >= pageCount} onClick={() => onChange(page + 1)} aria-label="下一頁">
        <ChevronRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
      </button>
    </nav>
  )
}
