import type { User } from '../../types.ts'
import { canSeeProject, isArchived, localToday, projectPhase } from './access.ts'
import type { Project } from './types.ts'

export type PhaseFilter = 'all' | 'active' | 'ended'
export type ProjectSort = 'updated' | 'start' | 'name'

export const phaseFilters: { value: PhaseFilter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'active', label: '進行中' },
  { value: 'ended', label: '已結束' },
]

export const sortOptions: { value: ProjectSort; label: string }[] = [
  { value: 'updated', label: '排序：最近更新' },
  { value: 'start', label: '排序：開始日' },
  { value: 'name', label: '排序：名稱' },
]

/** YYYY-MM-DD → YYYY/MM/DD */
export function formatDate(date: string): string {
  return date.slice(0, 10).replaceAll('-', '/')
}

/** ISO 時間（UTC）→ 本地日期 YYYY/MM/DD；直接切字串會在台灣凌晨 0～8 點少一天 */
export function formatLocalDate(iso: string): string {
  const time = new Date(iso)
  return Number.isNaN(time.getTime()) ? '' : formatDate(localToday(time))
}

export function formatPeriod(project: Pick<Project, 'startDate' | 'endDate'>): string {
  return `${formatDate(project.startDate)} – ${formatDate(project.endDate)}`
}

const sorters: Record<ProjectSort, (a: Project, b: Project) => number> = {
  updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
  start: (a, b) => b.startDate.localeCompare(a.startDate),
  name: (a, b) => a.name.localeCompare(b.name, 'zh-Hant'),
}

function matches(name: string, keyword: string): boolean {
  return name.toLowerCase().includes(keyword.trim().toLowerCase())
}

export interface WorkspaceView {
  /** 使用者看得到的專案數（套用搜尋、篩選之前） */
  visibleCount: number
  /** 要顯示的分組；被篩選掉的分組不在裡面 */
  groups: { phase: 'active' | 'ended'; title: string; projects: Project[] }[]
  /** 搜尋、篩選後剩下的專案數 */
  shownCount: number
}

/** 工作台：使用者看得到的專案，搜尋後依階段分組、排序 */
export function workspaceView(
  projects: readonly Project[],
  user: User,
  options: { filter: PhaseFilter; sort: ProjectSort; keyword: string },
  today: string,
): WorkspaceView {
  const visible = projects.filter((project) => canSeeProject(user, project))
  const found = visible.filter((project) => matches(project.name, options.keyword)).sort(sorters[options.sort])
  const groups = (
    [
      { phase: 'active', label: '進行中' },
      { phase: 'ended', label: '已結束' },
    ] as const
  )
    .filter(({ phase }) => options.filter === 'all' || options.filter === phase)
    .map(({ phase, label }) => {
      const list = found.filter((project) => projectPhase(project, today) === phase)
      return { phase, title: `${label}（${list.length}）`, projects: list }
    })
  return { visibleCount: visible.length, groups, shownCount: groups.reduce((sum, group) => sum + group.projects.length, 0) }
}

/** 歷史專案：已封存的專案，依封存時間新到舊，可搜尋名稱 */
export function archivedProjects(projects: readonly Project[], keyword: string): Project[] {
  return projects
    .filter((project) => isArchived(project) && matches(project.name, keyword))
    .sort((a, b) => (b.archivedAt ?? '').localeCompare(a.archivedAt ?? ''))
}
