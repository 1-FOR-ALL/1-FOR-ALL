import { ArrowRight, Folder } from 'lucide-react'
import { Link } from 'react-router'
import { formatMonthDay } from '../domain/format'
import { projectStats } from '../domain/listing'
import type { FileItem, Project } from '../domain/types'
import { homeHref } from '../routes'

/** 專案檔案區（設計稿 1-a）：3 欄專案卡片 */
export function ProjectCards({
  projects,
  items,
  hrefFor = (projectId) => homeHref({ area: 'project', projectId }),
}: {
  projects: readonly Project[]
  items: readonly FileItem[]
  /** 卡片連結；派發頁改為留在派發頁 */
  hrefFor?: (projectId: string) => string
}) {
  return (
    <div className="flex flex-col gap-6">
      <ul className="grid grid-cols-3 gap-6">
        {projects.map((project) => {
          const { count, latest } = projectStats(items, project.id)
          return (
            <li key={project.id}>
              <Link
                to={hrefFor(project.id)}
                className="flex h-19 items-center gap-4 rounded-lg border border-line bg-white px-4 hover:bg-paper-soft"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded bg-yellow-100">
                  <Folder className="size-5 text-ink" strokeWidth={1.5} aria-hidden="true" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[16px] leading-6 font-bold text-ink">{project.name}</span>
                  <span className="text-[13px] leading-5 text-ink-2">
                    {count} 個檔案{latest && `・更新 ${formatMonthDay(latest)}`}
                  </span>
                </span>
                <ArrowRight className="size-5 shrink-0 text-ink" strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </li>
          )
        })}
      </ul>
      <p className="text-[13px] leading-5 text-ink-2">共 {projects.length} 個專案</p>
    </div>
  )
}
