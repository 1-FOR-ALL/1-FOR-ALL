import { ArrowRight, Folder } from 'lucide-react'
import { Link } from 'react-router'
import { departmentLabels, type Department } from '../../../types'
import { formatMonthDay } from '../domain/format'
import { areaStats } from '../domain/listing'
import type { FileArea, FileItem, Project } from '../domain/types'
import { homeHref } from '../routes'
import { useAreaStatus } from '../store/hooks'
import { areaStatusText } from '../domain/areaStatus'

interface Card {
  key: string
  name: string
  area: FileArea
  href: string
}

/** 3 欄卡片（設計稿 1-a 專案卡片的版型）：名稱、「N 個檔案・更新 MM/DD」、箭頭 */
function AreaCards({ cards, items, footer }: { cards: Card[]; items: readonly FileItem[]; footer: string }) {
  return (
    <div className="flex flex-col gap-6">
      <ul className="grid grid-cols-3 gap-6">
        {cards.map((card) => {
          return (
            <li key={card.key}>
              <Link to={card.href} className="flex h-19 items-center gap-4 rounded-lg border border-line bg-white px-4 hover:bg-paper-soft">
                <span className="flex size-10 shrink-0 items-center justify-center rounded bg-yellow-100">
                  <Folder className="size-5 text-ink" strokeWidth={1.5} aria-hidden="true" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[16px] leading-6 font-bold text-ink">{card.name}</span>
                  <CardSummary area={card.area} items={items} />
                </span>
                <ArrowRight className="size-5 shrink-0 text-ink" strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </li>
          )
        })}
      </ul>
      <p className="text-[13px] leading-5 text-ink-2">{footer}</p>
    </div>
  )
}

/** 「N 個檔案・更新 MM/DD」；後端模式還沒讀到時顯示檔案區的載入狀態 */
function CardSummary({ area, items }: { area: FileArea; items: readonly FileItem[] }) {
  const status = areaStatusText(useAreaStatus(area))
  const { count, latest } = areaStats(items, area)
  return (
    <span className="text-[13px] leading-5 text-ink-2">
      {status ?? `${count} 個檔案${latest ? `・更新 ${formatMonthDay(latest)}` : ''}`}
    </span>
  )
}

/** 專案檔案區：專案卡片 */
export function ProjectCards({
  projects,
  items,
  hrefFor = (projectId) => homeHref({ area: 'project', projectId }),
}: {
  projects: readonly Project[]
  items: readonly FileItem[]
  /** 卡片連結；首頁前往專案管理等待頁，派發頁留在派發頁 */
  hrefFor?: (projectId: string) => string
}) {
  const cards = projects.map((project) => ({
    key: project.id,
    name: project.name,
    area: { type: 'project', projectId: project.id } as const,
    href: hrefFor(project.id),
  }))
  return <AreaCards cards={cards} items={items} footer={`共 ${projects.length} 個專案`} />
}

/** 管理員的部門檔案區：部門卡片 */
export function DepartmentCards({ items, hrefFor }: { items: readonly FileItem[]; hrefFor: (department: Department) => string }) {
  const departments = Object.keys(departmentLabels) as Department[]
  const cards = departments.map((department) => ({
    key: department,
    name: departmentLabels[department],
    area: { type: 'department', department } as const,
    href: hrefFor(department),
  }))
  return <AreaCards cards={cards} items={items} footer={`共 ${departments.length} 個部門`} />
}
