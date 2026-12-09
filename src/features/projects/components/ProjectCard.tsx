import { Link } from 'react-router'
import { StatusTag } from '../../../components/ui/StatusTag'
import { departmentLabels } from '../../../types'
import { projectPath } from '../api'
import { formatPeriod } from '../listing'
import type { Project } from '../types'
import { MemberAvatars } from './parts'

/**
 * 專案卡（設計稿「2. 專案工作台」）：365×180 白底卡片，名稱 700 16、右側部門標籤、期間 mono 13、底部成員頭像。
 * 任務統計和進度條等任務派發串接後再顯示。
 */
export function ProjectCard({ project }: { project: Project }) {
  return (
    <Link
      to={`${projectPath(project.id)}/tasks`}
      className="flex h-45 flex-col rounded-lg border border-line bg-white px-6 py-5 outline-offset-2 hover:bg-yellow-50 focus-visible:outline focus-visible:outline-ink"
    >
      <span className="flex items-center gap-2">
        <span className="truncate text-[16px] leading-6 font-bold text-ink">{project.name}</span>
        <StatusTag type="範圍">{departmentLabels[project.department]}</StatusTag>
      </span>
      <span className="mt-2 font-mono text-[13px] leading-5 font-medium text-ink-2">{formatPeriod(project)}</span>
      <span className="mt-auto">
        <MemberAvatars members={project.members} />
      </span>
    </Link>
  )
}
