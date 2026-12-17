import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'

export interface Crumb {
  label: string
  href: string
}

/** 資料夾麵包屑：「個人檔案區 / 2026 專案資料」；最後一段為目前位置、不可點 */
export function Breadcrumb({ crumbs }: { crumbs: readonly Crumb[] }) {
  return (
    <nav aria-label="目前位置" className="flex flex-wrap items-center gap-1 text-[15px] leading-6 text-ink-2">
      {crumbs.map((crumb, index) => {
        const last = index === crumbs.length - 1
        return (
          <span key={crumb.href} className="flex items-center gap-1">
            {index > 0 && (
              <>
                <ChevronRight className="size-4 text-ink-3" strokeWidth={1.5} aria-hidden="true" />
                <span className="sr-only">/</span>
              </>
            )}
            {last ? (
              <span aria-current="location" className="font-bold text-ink">
                {crumb.label}
              </span>
            ) : (
              <Link to={crumb.href} className="hover:text-ink hover:underline">
                {crumb.label}
              </Link>
            )}
          </span>
        )
      })}
    </nav>
  )
}
