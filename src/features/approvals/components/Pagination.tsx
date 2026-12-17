import { Pagination as SharedPagination } from '../../../components/ui/Pagination'
import { pageCount } from './paging'

/** 列表底部：左側「共 N 筆」，中間為共用「分頁」 */
export function Pagination({ total, page, onChange }: { total: number; page: number; onChange: (page: number) => void }) {
  return (
    <div className="mt-8 grid grid-cols-[1fr_auto_1fr] items-center">
      <p className="text-[15px] text-ink-2">共 {total} 筆</p>
      <SharedPagination page={page} pageCount={pageCount(total)} onChange={onChange} />
      <span />
    </div>
  )
}
